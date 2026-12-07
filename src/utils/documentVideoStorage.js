const { randomUUID } = require('node:crypto');
const { createWriteStream } = require('node:fs');
const fs = require('node:fs/promises');
const path = require('node:path');
const { pipeline } = require('node:stream/promises');

const DATA_ROOT = process.env.DOCUMENT_DATA_DIR || path.resolve(__dirname, '../../data');
const VIDEO_ROOT = path.resolve(DATA_ROOT, 'video');
const MAX_VIDEO_BYTES = 200 * 1024 * 1024;
const VIDEO_TYPES = new Map([
  ['.mp4', 'video/mp4'],
  ['.m4v', 'video/mp4'],
  ['.mov', 'video/quicktime'],
  ['.webm', 'video/webm'],
  ['.3gp', 'video/3gpp'],
  ['.3gpp', 'video/3gpp'],
]);

const getVideoType = (name) => VIDEO_TYPES.get(path.extname(name).toLowerCase());

const isVideoFileName = (name) =>
  /^[\w.-]{1,180}$/.test(name)
  && !name.startsWith('.')
  && !name.includes('..')
  && !/^(con|prn|aux|nul|com[0-9]|lpt[0-9])\./i.test(name)
  && Boolean(getVideoType(name));

// Route handlers validate and normalize the TT before calling storage.
const videoDirectory = (baseTt, kind) =>
  kind === 'parts' ? path.join(VIDEO_ROOT, baseTt, 'hpt') : path.join(VIDEO_ROOT, baseTt);

const findVideo = async (dir, name) => {
  if (!isVideoFileName(name)) return null;
  try {
    const info = await fs.lstat(path.join(dir, name));
    return info.isFile() ? path.join(dir, name) : null;
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
};

const listVideos = async (dir) => {
  try {
    const entries = await fs.readdir(dir, { withFileTypes: true });
    return entries.filter((entry) => entry.isFile() && isVideoFileName(entry.name))
      .map((entry) => entry.name).sort();
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
};

const uploadError = (status, message) => Object.assign(new Error(message), { status });

const saveVideo = async (req, dir, name) => {
  if (Number(req.headers['content-length']) > MAX_VIDEO_BYTES) {
    throw uploadError(413, 'Video vượt quá 200 MB');
  }
  await fs.mkdir(dir, { recursive: true });
  const temporaryFile = path.join(dir, `.${randomUUID()}.upload`);
  let bytes = 0;

  async function* readVideo() {
    for await (const chunk of req.iterator({ destroyOnReturn: false })) {
      bytes += chunk.length;
      if (bytes > MAX_VIDEO_BYTES) throw uploadError(413, 'Video vượt quá 200 MB');
      yield chunk;
    }
    if (!bytes) throw uploadError(400, 'Tệp video rỗng');
  }

  try {
    await pipeline(readVideo(), createWriteStream(temporaryFile, { flags: 'wx' }));
    await fs.link(temporaryFile, path.join(dir, name));
  } catch (error) {
    if (error.code === 'EEXIST') throw uploadError(409, 'Video trùng tên trong chứng từ');
    throw error;
  } finally {
    await fs.rm(temporaryFile, { force: true });
  }
};

module.exports = { findVideo, getVideoType, isVideoFileName, listVideos, saveVideo, videoDirectory };
