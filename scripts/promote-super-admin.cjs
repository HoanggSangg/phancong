require('dotenv').config();
const mongoose = require('mongoose');
(async () => {
 const username = process.argv[2]?.trim().toLowerCase();
 if (!username) throw new Error('Cần username');
 await mongoose.connect(process.env.MONGODB_URI || 'mongodb://localhost:27017/phancong', { serverSelectionTimeoutMS: 10000 });
 const users = mongoose.connection.collection('users');
 const user = await users.findOne({ username });
 if (!user) throw new Error('Không tìm thấy tài khoản');
 if (user.isActive === false) throw new Error('Tài khoản đang bị khóa');
 console.log(JSON.stringify({ username: user.username, role: user.role, apply: process.argv.includes('--apply') }));
 if (process.argv.includes('--apply')) {
  await users.updateOne({ _id: user._id }, { $set: { role: 'super_admin' } });
  console.log(JSON.stringify(await users.findOne({ _id: user._id }, { projection: { _id: 0, username: 1, role: 1, isActive: 1 } })));
 }
})().catch(() => { console.error('Không thể cấp quyền: kiểm tra kết nối MongoDB, username và trạng thái tài khoản.'); process.exitCode=1; }).finally(() => mongoose.disconnect());
