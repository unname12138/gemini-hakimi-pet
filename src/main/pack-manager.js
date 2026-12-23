const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

const BASE_REMOTE = 'https://raw.githubusercontent.com/hunmer/aboutme-pets/main/pets/gemini';

/**
 * 管理 hunmer/aboutme-pets 的 Gemini 100 动作包（CC BY-NC-SA 4.0）
 * 本地已预缓存 32 个核心动作，其余动作支持按需即时下载缓存
 */
class AboutMePackManager {
  constructor(rootDir) {
    this.rootDir = rootDir;
    this.packDir = path.join(rootDir, 'assets', 'aboutme-gemini');
    this.manifest = null;
    this.actionsMap = new Map();
    this.downloading = new Map();
    this.loadIndex();
  }

  loadIndex() {
    this.actionsMap.clear();
    const manifestPath = path.join(this.packDir, 'manifest.json');
    const actionsPath = path.join(this.packDir, 'actions.json');

    if (fs.existsSync(manifestPath)) {
      this.manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      for (const anim of this.manifest.animations || []) {
        this.actionsMap.set(anim.id, anim);
      }
    }
    if (fs.existsSync(actionsPath)) {
      const actionsJson = JSON.parse(fs.readFileSync(actionsPath, 'utf8'));
      for (const anim of actionsJson.animations || []) {
        if (!this.actionsMap.has(anim.id)) {
          this.actionsMap.set(anim.id, anim);
        }
      }
    }
  }

  getLocalWebpPath(anim) {
    if (!anim || !anim.sources?.webp) return null;
    return path.join(this.packDir, anim.sources.webp);
  }

  isCached(id) {
    const anim = this.actionsMap.get(id);
    const localPath = this.getLocalWebpPath(anim);
    return Boolean(localPath && fs.existsSync(localPath) && fs.statSync(localPath).size > 10240);
  }

  getActionMeta(id) {
    const anim = this.actionsMap.get(id);
    if (!anim) return null;
    const localPath = this.getLocalWebpPath(anim);
    const cached = this.isCached(id);
    return {
      ...anim,
      cached,
      webpUrl: cached && localPath ? pathToFileURL(localPath).href : ''
    };
  }

  getCatalog() {
    const list = [];
    for (const [id] of this.actionsMap) {
      list.push(this.getActionMeta(id));
    }
    const avatarPath = path.join(this.packDir, 'avatar.webp');
    return {
      id: this.manifest?.id || 'gemini-pet',
      regions: this.manifest?.regions || [],
      movement: this.manifest?.movement || {},
      idleAnimationId: this.manifest?.idleAnimationId || '待机呼吸休闲',
      avatarUrl: fs.existsSync(avatarPath) ? pathToFileURL(avatarPath).href : '',
      actions: list,
      cachedCount: list.filter((a) => a.cached).length,
      totalCount: list.length
    };
  }

  async ensureAction(id) {
    const anim = this.actionsMap.get(id);
    if (!anim) return null;
    if (this.isCached(id)) {
      return this.getActionMeta(id);
    }
    if (this.downloading.has(id)) {
      return this.downloading.get(id);
    }

    const promise = (async () => {
      const rel = anim.sources?.webp;
      if (!rel) return null;
      const encodedRel = rel.split('/').map(encodeURIComponent).join('/');
      const url = `${BASE_REMOTE}/${encodedRel}`;
      const dest = path.join(this.packDir, rel);
      const res = await fetch(url);
      if (!res.ok) {
        throw new Error(`下载动作失败 (${res.status}): ${id}`);
      }
      const buf = Buffer.from(await res.arrayBuffer());
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, buf);
      return this.getActionMeta(id);
    })().finally(() => {
      this.downloading.delete(id);
    });

    this.downloading.set(id, promise);
    return promise;
  }
}

module.exports = { AboutMePackManager };
