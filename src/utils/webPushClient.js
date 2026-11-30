let client;

// web-push v4 is ESM; keep the existing CommonJS backend compatible with Node 20.
const getWebPushClient = () => {
  client ||= import('web-push').then((module) => ({ ...module }));
  return client;
};

module.exports = { getWebPushClient };
