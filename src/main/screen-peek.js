/**
 * 屏幕感知与当前窗口上下文模块
 * 使用 Electron 原生 desktopCapturer 截取低清 JPEG + 轻量获取前台窗口标题与系统资源
 * 所有截图仅临时保存在本地 runtime/vision/screen.jpg（覆盖写入，绝不上传第三方）
 */
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFile } = require('child_process');
const { desktopCapturer } = require('electron');

const PS_ACTIVE_WINDOW = `
Add-Type @"
using System;
using System.Runtime.InteropServices;
using System.Text;
public class WinInfo {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr hWnd, StringBuilder text, int count);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
}
"@
$h = [WinInfo]::GetForegroundWindow()
$sb = New-Object System.Text.StringBuilder 256
[void][WinInfo]::GetWindowText($h, $sb, 256)
$pidOut = 0
[void][WinInfo]::GetWindowThreadProcessId($h, [ref]$pidOut)
$pname = ""
try { $pname = (Get-Process -Id $pidOut -ErrorAction SilentlyContinue).ProcessName } catch {}
Write-Output "$pname ||| $($sb.ToString())"
`;

function getActiveWindowInfo() {
  return new Promise((resolve) => {
    if (process.platform !== 'win32') {
      return resolve({ processName: '', title: '' });
    }
    const encoded = Buffer.from(PS_ACTIVE_WINDOW, 'utf16le').toString('base64');
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-EncodedCommand', encoded],
      { timeout: 2500, windowsHide: true },
      (err, stdout) => {
        if (err || !stdout) return resolve({ processName: '', title: '' });
        const line = stdout.trim().split(/\r?\n/).pop() || '';
        const [processName = '', title = ''] = line.split(' ||| ').map((s) => s.trim());
        resolve({ processName, title });
      }
    );
  });
}

function getSystemVitals() {
  const totalMem = os.totalmem();
  const freeMem = os.freemem();
  const memUsedPct = Math.round(((totalMem - freeMem) / totalMem) * 100);
  const now = new Date();
  const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  return { memUsedPct, timeStr };
}

const PS_CAPTURE_FALLBACK = (outPath) => `
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
$bounds = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$bmp = New-Object System.Drawing.Bitmap($bounds.Width, $bounds.Height)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.CopyFromScreen($bounds.Location, [System.Drawing.Point]::Empty, $bounds.Size)
$w = 1280
$h = [Math]::Max(1, [int]($bounds.Height * 1280 / $bounds.Width))
$thumb = New-Object System.Drawing.Bitmap($w, $h)
$g2 = [System.Drawing.Graphics]::FromImage($thumb)
$g2.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
$g2.DrawImage($bmp, 0, 0, $w, $h)
$thumb.Save('${outPath.replace(/'/g, "''")}', [System.Drawing.Imaging.ImageFormat]::Jpeg)
$g2.Dispose(); $thumb.Dispose(); $g.Dispose(); $bmp.Dispose()
`;

function captureViaDotNet(outPath) {
  return new Promise((resolve, reject) => {
    const encoded = Buffer.from(PS_CAPTURE_FALLBACK(outPath), 'utf16le').toString('base64');
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-EncodedCommand', encoded],
      { timeout: 6000, windowsHide: true },
      (err) => {
        if (err) return reject(err);
        if (!fs.existsSync(outPath) || fs.statSync(outPath).size < 1024) {
          return reject(new Error('截屏结果为空'));
        }
        resolve(fs.readFileSync(outPath));
      }
    );
  });
}

async function captureScreenToFile(visionDir) {
  fs.mkdirSync(visionDir, { recursive: true });
  const outPath = path.join(visionDir, 'screen.jpg');

  let jpegBuf = null;
  try {
    const sources = await desktopCapturer.getSources({
      types: ['screen'],
      thumbnailSize: { width: 1280, height: 720 }
    });
    if (sources && sources.length > 0) {
      const buf = sources[0].thumbnail.toJPEG(72);
      if (buf && buf.length > 2048) {
        jpegBuf = buf;
        fs.writeFileSync(outPath, jpegBuf);
      }
    }
  } catch (_) {
    // 降级到 .NET 截屏
  }

  if (!jpegBuf) {
    jpegBuf = await captureViaDotNet(outPath);
  }

  const activeWin = await getActiveWindowInfo();
  const vitals = getSystemVitals();

  return {
    filePath: outPath,
    base64: jpegBuf.toString('base64'),
    sizeKB: Math.round(jpegBuf.length / 1024),
    activeWin,
    vitals
  };
}

module.exports = { captureScreenToFile, getActiveWindowInfo, getSystemVitals };
