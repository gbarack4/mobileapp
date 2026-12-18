const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const START = 1791375000000;
const tokens = {
  AccessToken: "access-test",
  IdToken: "identity-test",
  RefreshToken: "refresh-test",
  ExpiresIn: 3600,
};

function setup(options = {}) {
  let now = START;
  const storage = options.storage ?? { credential: null };
  const calls = { refresh: 0, oauthRefresh: 0, revoke: [], logout: 0 };
  const modules = new Map();
  class Clock extends Date {
    static now() {
      return now;
    }
  }
  const mocks = {
    "./token-storage": {
      readRefreshToken: async () => storage.credential,
      writeRefreshToken: async (value) => {
        storage.credential = value;
      },
      removeRefreshToken: async () => {
        storage.credential = null;
      },
    },
    "./cognito.client": {
      refreshCognitoSession: async () => {
        calls.refresh++;
        if (options.refresh) return options.refresh();
        return {
          accessToken: "access-fresh",
          idToken: "id-fresh",
          expiresIn: 3600,
        };
      },
      revokeCognitoRefreshToken: async (token) => {
        calls.revoke.push(token);
      },
    },
    "./oauth-client": {
      refreshOAuthSession: async () => {
        calls.oauthRefresh++;
        return {
          accessToken: "oauth-access",
          idToken: "oauth-id",
          expiresIn: 3600,
        };
      },
    },
    "./oauth-logout": {
      logoutOAuthBrowserSession: async () => {
        calls.logout++;
      },
    },
    "./oauth-transaction": { clearOAuthTransaction: async () => {} },
    "../../services/ios-push-registration": {
      unregisterIosPushSession: async () => {},
    },
    "./auth-api": {
      syncCognitoUser: async () => ({
        userId: "user-test",
        email: "user@example.com",
      }),
      updateRegistrationProfile: async () => {},
    },
  };
  function load(name) {
    if (mocks[name]) return mocks[name];
    if (modules.has(name)) return modules.get(name);
    const file = path.join(__dirname, "../src/lib/auth", name + ".ts");
    const source = ts.transpileModule(fs.readFileSync(file, "utf8"), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
      },
    }).outputText;
    const exports = {};
    vm.runInNewContext(source, {
      exports,
      require: load,
      Date: Clock,
      Error,
      JSON,
      Promise,
      Number,
      console,
    });
    modules.set(name, exports);
    return exports;
  }
  const manager = load("./session-manager");
  return {
    manager,
    storage,
    calls,
    advance: (ms) => {
      now += ms;
    },
    login: (method = "password") =>
      manager.setCognitoSession(tokens, undefined, undefined, method),
  };
}

function networkError() {
  const error = new Error("Failed to fetch");
  error.name = "TypeError";
  return error;
}

test("no inactivity API remains on the session manager", () => {
  const { manager } = setup();
  for (const name of [
    "recordSessionActivity",
    "expireInactiveSession",
    "getSessionIdleRemaining",
    "getSessionExpiredSnapshot",
  ]) {
    assert.equal(name in manager, false, name);
  }
});

test("credentials are stored without an activity timestamp", async () => {
  const h = setup();
  await h.login();
  assert.deepEqual(JSON.parse(h.storage.credential), {
    version: 1,
    refreshToken: "refresh-test",
    refreshMethod: "password",
  });
});

for (const [label, ms] of [
  ["3 hours", 3 * HOUR],
  ["24 hours", DAY],
  ["several days", 5 * DAY],
]) {
  test(`session stays signed in after ${label} of inactivity`, async () => {
    const h = setup();
    await h.login();
    h.advance(ms);
    const session = await h.manager.getValidCognitoSession();
    assert.equal(session?.accessToken, "access-fresh");
    assert.equal(h.calls.refresh, 1);
    assert.deepEqual(h.calls.revoke, []);
    assert.notEqual(h.storage.credential, null);
  });
}

test("app restart restores from storage and refreshes, even with a stale legacy timestamp", async () => {
  const h = setup({
    storage: {
      credential: JSON.stringify({
        version: 1,
        refreshToken: "refresh-old",
        refreshMethod: "password",
        lastActivityAt: START - 10 * DAY,
      }),
    },
  });
  const session = await h.manager.getValidCognitoSession();
  assert.equal(session?.user.id, "user-test");
  assert.equal(h.calls.refresh, 1);
  assert.deepEqual(h.calls.revoke, []);
  assert.notEqual(h.storage.credential, null);
});

test("a legacy bare refresh token string still restores", async () => {
  const h = setup({ storage: { credential: "refresh-bare" } });
  const session = await h.manager.getValidCognitoSession();
  assert.ok(session);
  assert.equal(h.calls.refresh, 1);
});

test("expired access token refreshes via OAuth for Google/Apple sessions", async () => {
  const h = setup();
  await h.login("oauth");
  h.advance(2 * HOUR);
  const session = await h.manager.getValidCognitoSession();
  assert.equal(session?.accessToken, "oauth-access");
  assert.equal(h.calls.oauthRefresh, 1);
  assert.equal(h.calls.refresh, 0);
});

test("a still-valid access token is reused without refreshing", async () => {
  const h = setup();
  await h.login();
  h.advance(10 * 60 * 1000);
  await h.manager.getValidCognitoSession();
  assert.equal(h.calls.refresh, 0);
});

test("a transient network failure keeps the credential and the next call recovers", async () => {
  let fail = true;
  const h = setup({
    refresh: async () => {
      if (fail) throw networkError();
      return { accessToken: "a2", idToken: "i2", expiresIn: 3600 };
    },
  });
  await h.login();
  h.advance(2 * HOUR);
  await assert.rejects(h.manager.getValidCognitoSession(), /Failed to fetch/);
  assert.notEqual(h.storage.credential, null);
  assert.deepEqual(h.calls.revoke, []);
  fail = false;
  const session = await h.manager.getValidCognitoSession();
  assert.equal(session?.accessToken, "a2");
});

test("an invalid or revoked refresh token signs the user out", async () => {
  const h = setup({
    refresh: async () => {
      const error = new Error("Refresh Token has been revoked");
      error.name = "NotAuthorizedException";
      throw error;
    },
  });
  await h.login();
  h.advance(2 * HOUR);
  assert.equal(await h.manager.getValidCognitoSession(), null);
  assert.equal(h.storage.credential, null);
  assert.equal(h.manager.getSessionSnapshot(), null);
});

test("a deleted user signs the user out", async () => {
  const h = setup({
    refresh: async () => {
      const error = new Error("User does not exist");
      error.name = "UserNotFoundException";
      throw error;
    },
  });
  await h.login();
  h.advance(2 * HOUR);
  assert.equal(await h.manager.getValidCognitoSession(), null);
  assert.equal(h.storage.credential, null);
});

test("concurrent refreshes share one request", async () => {
  const h = setup();
  await h.login();
  h.advance(2 * HOUR);
  const results = await Promise.all([
    h.manager.getValidCognitoSession(),
    h.manager.getValidCognitoSession(),
    h.manager.getValidCognitoSession(),
  ]);
  assert.equal(h.calls.refresh, 1);
  assert.equal(new Set(results.map((value) => value?.accessToken)).size, 1);
});

test("manual sign-out revokes the token, clears storage, and runs OAuth logout once", async () => {
  const h = setup();
  await h.login("oauth");
  await h.manager.signOutCognitoSession();
  assert.equal(h.manager.getSessionSnapshot(), null);
  assert.equal(h.storage.credential, null);
  assert.deepEqual(h.calls.revoke, ["refresh-test"]);
  assert.equal(h.calls.logout, 1);
});

test("manual password sign-out skips hosted OAuth logout", async () => {
  const h = setup();
  await h.login("password");
  await h.manager.signOutCognitoSession();
  assert.equal(h.calls.logout, 0);
  assert.deepEqual(h.calls.revoke, ["refresh-test"]);
});

test("a late refresh cannot restore a signed-out session", async () => {
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  const h = setup({
    refresh: async () => {
      await gate;
      return { accessToken: "late", idToken: "late", expiresIn: 3600 };
    },
  });
  await h.login();
  h.advance(2 * HOUR);
  const pending = h.manager.getValidCognitoSession();
  await h.manager.signOutCognitoSession();
  release();
  assert.equal(await pending, null);
  assert.equal(h.manager.getSessionSnapshot(), null);
  assert.equal(h.storage.credential, null);
});
