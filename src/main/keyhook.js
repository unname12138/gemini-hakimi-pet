/**
 * Windows 零编译轻量全局按键脉冲监听器
 * 隐私声明：本模块仅监听是否有按键按下的「节奏脉冲」，
 * 绝不读取、记录、打印或传输任何具体按键字符/键码！
 */
const { spawn } = require('child_process');
const EventEmitter = require('events');

const PS_SCRIPT = `
$ErrorActionPreference = 'SilentlyContinue'
Add-Type -TypeDefinition @"
using System;
using System.Diagnostics;
using System.Runtime.InteropServices;

public static class KeyPulseHook {
    private const int WH_KEYBOARD_LL = 13;
    private const int WM_KEYDOWN = 0x0100;
    private const int WM_SYSKEYDOWN = 0x0104;

    private delegate IntPtr LowLevelKeyboardProc(int nCode, IntPtr wParam, IntPtr lParam);
    private static LowLevelKeyboardProc _proc = HookCallback;
    private static IntPtr _hookID = IntPtr.Zero;
    private static long _lastTick = 0;

    public static void Start() {
        using (Process curProcess = Process.GetCurrentProcess())
        using (ProcessModule curModule = curProcess.MainModule) {
            _hookID = SetWindowsHookEx(WH_KEYBOARD_LL, _proc, GetModuleHandle(curModule.ModuleName), 0);
        }
        MSG msg;
        while (GetMessage(out msg, IntPtr.Zero, 0, 0) != 0) {
            TranslateMessage(ref msg);
            DispatchMessage(ref msg);
        }
        if (_hookID != IntPtr.Zero) {
            UnhookWindowsHookEx(_hookID);
        }
    }

    private static IntPtr HookCallback(int nCode, IntPtr wParam, IntPtr lParam) {
        if (nCode >= 0 && (wParam == (IntPtr)WM_KEYDOWN || wParam == (IntPtr)WM_SYSKEYDOWN)) {
            long now = Environment.TickCount;
            if (now - _lastTick >= 55 || now < _lastTick) {
                _lastTick = now;
                Console.WriteLine("K");
                Console.Out.Flush();
            }
        }
        return CallNextHookEx(_hookID, nCode, wParam, lParam);
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct MSG {
        public IntPtr hwnd;
        public uint message;
        public IntPtr wParam;
        public IntPtr lParam;
        public uint time;
        public int pt_x;
        public int pt_y;
    }

    [DllImport("user32.dll", CharSet = CharSet.Auto, SetLastError = true)]
    private static extern IntPtr SetWindowsHookEx(int idHook, LowLevelKeyboardProc lpfn, IntPtr hMod, uint dwThreadId);

    [DllImport("user32.dll", CharSet = CharSet.Auto, SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool UnhookWindowsHookEx(IntPtr hhk);

    [DllImport("user32.dll", CharSet = CharSet.Auto, SetLastError = true)]
    private static extern IntPtr CallNextHookEx(IntPtr hhk, int nCode, IntPtr wParam, IntPtr lParam);

    [DllImport("kernel32.dll", CharSet = CharSet.Auto, SetLastError = true)]
    private static extern IntPtr GetModuleHandle(string lpModuleName);

    [DllImport("user32.dll")]
    private static extern int GetMessage(out MSG lpMsg, IntPtr hWnd, uint wMsgFilterMin, uint wMsgFilterMax);

    [DllImport("user32.dll")]
    private static extern bool TranslateMessage(ref MSG lpMsg);

    [DllImport("user32.dll")]
    private static extern IntPtr DispatchMessage(ref MSG lpMsg);
}
"@
[KeyPulseHook]::Start()
`;

class KeyPulseWatcher extends EventEmitter {
  constructor() {
    super();
    this.proc = null;
    this.running = false;
  }

  start() {
    if (this.running || process.platform !== 'win32') return;
    this.running = true;
    try {
      const encoded = Buffer.from(PS_SCRIPT, 'utf16le').toString('base64');
      this.proc = spawn(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-EncodedCommand', encoded],
        {
          stdio: ['ignore', 'pipe', 'ignore'],
          windowsHide: true
        }
      );

      this.proc.stdout.on('data', (chunk) => {
        const text = chunk.toString('utf8');
        let pulses = 0;
        for (let i = 0; i < text.length; i++) {
          if (text[i] === 'K') pulses++;
        }
        if (pulses > 0) {
          this.emit('pulse', pulses);
        }
      });

      this.proc.on('exit', () => {
        this.proc = null;
        this.running = false;
      });

      this.proc.on('error', () => {
        this.proc = null;
        this.running = false;
      });
    } catch (err) {
      this.running = false;
      console.warn('[KeyHook] 启动失败，将优雅降级:', err.message);
    }
  }

  stop() {
    this.running = false;
    if (this.proc) {
      try {
        this.proc.kill();
      } catch (_) {
        // ignore
      }
      this.proc = null;
    }
  }
}

module.exports = { KeyPulseWatcher };
