const fs = require('node:fs');
const path = require('node:path');
const { getWebPushClient } = require('./webPushClient');

let config;
const keyFile = path.join(__dirname, '../../.web-push-vapid.json');

const getWebPushConfig = async () => {
  if (config) return config;
  const webpush = await getWebPushClient();
  let publicKey = process.env.WEB_PUSH_PUBLIC_KEY;
  let privateKey = process.env.WEB_PUSH_PRIVATE_KEY;
  if (Boolean(publicKey) !== Boolean(privateKey)) {
    throw new Error('Cần cấu hình đủ WEB_PUSH_PUBLIC_KEY và WEB_PUSH_PRIVATE_KEY');
  }
  if (!publicKey) {
    if (!fs.existsSync(keyFile)) {
      const generated = webpush.generateVAPIDKeys();
      try {
        fs.writeFileSync(keyFile, JSON.stringify(generated), { flag: 'wx', mode: 0o600 });
      } catch (error) {
        if (error.code !== 'EEXIST') throw error;
      }
    }
    ({ publicKey, privateKey } = JSON.parse(fs.readFileSync(keyFile, 'utf8')));
  }
  const subject = process.env.WEB_PUSH_SUBJECT || 'https://otobathanh.vn';
  webpush.setVapidDetails(subject, publicKey, privateKey);
  config = { publicKey, privateKey, subject };
  return config;
};

module.exports = { getWebPushConfig };
