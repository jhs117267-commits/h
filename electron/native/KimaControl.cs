using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;
using System.Speech.Synthesis;
using System.Text;
using System.Threading;
using System.Windows.Automation;
using System.Windows.Forms;

namespace KimaNativeControl
{
    internal static class Program
    {
        // --- Win32 DPI Awareness ---
        [DllImport("user32.dll")]
        private static extern bool SetProcessDPIAware();

        [DllImport("user32.dll")]
        private static extern IntPtr SetProcessDpiAwarenessContext(int dpiFlag);
        private const int DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2 = -4;

        // --- Win32 Input & Window APIs ---
        [DllImport("user32.dll", SetLastError = true)]
        private static extern uint SendInput(uint nInputs, INPUT[] pInputs, int cbSize);

        [DllImport("user32.dll")]
        private static extern bool GetCursorPos(out POINT lpPoint);

        [DllImport("user32.dll")]
        private static extern int GetSystemMetrics(int nIndex);

        [DllImport("user32.dll")]
        private static extern short GetAsyncKeyState(int vKey);

        [DllImport("user32.dll")]
        private static extern IntPtr GetForegroundWindow();

        [DllImport("user32.dll")]
        private static extern bool SetForegroundWindow(IntPtr hWnd);

        [DllImport("user32.dll")]
        private static extern bool BringWindowToTop(IntPtr hWnd);

        [DllImport("user32.dll")]
        private static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);

        [DllImport("user32.dll")]
        private static extern bool IsIconic(IntPtr hWnd);

        [DllImport("user32.dll")]
        private static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);

        [DllImport("user32.dll")]
        private static extern bool AttachThreadInput(uint idAttach, uint idAttachTo, bool fAttach);

        [DllImport("kernel32.dll")]
        private static extern uint GetCurrentThreadId();

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        private static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);

        [DllImport("user32.dll")]
        private static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);

        [DllImport("user32.dll")]
        private static extern bool IsWindowVisible(IntPtr hWnd);

        private delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

        [DllImport("user32.dll")]
        private static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);

        [DllImport("gdi32.dll")]
        private static extern int GetDeviceCaps(IntPtr hdc, int nIndex);

        private const int SW_RESTORE = 9;
        private const int SM_XVIRTUALSCREEN = 76;
        private const int SM_YVIRTUALSCREEN = 77;
        private const int SM_CXVIRTUALSCREEN = 78;
        private const int SM_CYVIRTUALSCREEN = 79;

        private const uint INPUT_MOUSE = 0;
        private const uint INPUT_KEYBOARD = 1;

        private const uint MOUSEEVENTF_MOVE = 0x0001;
        private const uint MOUSEEVENTF_LEFTDOWN = 0x0002;
        private const uint MOUSEEVENTF_LEFTUP = 0x0004;
        private const uint MOUSEEVENTF_RIGHTDOWN = 0x0008;
        private const uint MOUSEEVENTF_RIGHTUP = 0x0010;
        private const uint MOUSEEVENTF_WHEEL = 0x0800;
        private const uint MOUSEEVENTF_VIRTUALDESK = 0x4000;
        private const uint MOUSEEVENTF_ABSOLUTE = 0x8000;

        private const uint KEYEVENTF_KEYUP = 0x0002;
        private const uint KEYEVENTF_UNICODE = 0x0004;
        private const int VK_ESCAPE = 0x1B;
        private const ushort VK_RETURN = 0x0D;

        [StructLayout(LayoutKind.Sequential)]
        private struct POINT
        {
            public int X;
            public int Y;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct RECT
        {
            public int Left;
            public int Top;
            public int Right;
            public int Bottom;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct INPUT
        {
            public uint type;
            public InputUnion u;
        }

        [StructLayout(LayoutKind.Explicit)]
        private struct InputUnion
        {
            [FieldOffset(0)]
            public MOUSEINPUT mi;
            [FieldOffset(0)]
            public KEYBDINPUT ki;
            [FieldOffset(0)]
            public HARDWAREINPUT hi;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct MOUSEINPUT
        {
            public int dx;
            public int dy;
            public int mouseData;
            public uint dwFlags;
            public uint time;
            public IntPtr dwExtraInfo;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct KEYBDINPUT
        {
            public ushort wVk;
            public ushort wScan;
            public uint dwFlags;
            public uint time;
            public IntPtr dwExtraInfo;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct HARDWAREINPUT
        {
            public uint uMsg;
            public ushort wParamL;
            public ushort wParamH;
        }

        private static SpeechSynthesizer _synthesizer;
        private static volatile bool _guardActive;
        private static volatile bool _programmaticMove;
        private static POINT _lastExpectedPos;
        private static readonly object _speechLock = new object();

        [STAThread]
        private static int Main(string[] args)
        {
            try
            {
                SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
            }
            catch (Exception dpiEx)
            {
                Console.Error.WriteLine("[KimaControl] Per-monitor DPI setup fallback: " + dpiEx.Message);
                try
                {
                    SetProcessDPIAware();
                }
                catch (Exception legacyEx)
                {
                    Console.Error.WriteLine("[KimaControl] Legacy DPI setup skipped: " + legacyEx.Message);
                }
            }

            if (args.Length > 0 && args[0] == "daemon")
            {
                RunDaemon();
                return 0;
            }

            if (args.Length == 0)
            {
                Console.WriteLine("{\"ok\":true,\"ready\":true}");
                return 0;
            }

            Console.WriteLine(ExecuteCommandLine(args));
            return 0;
        }

        private static void RunDaemon()
        {
            Thread guardThread = new Thread(GuardLoop) { IsBackground = true };
            guardThread.Start();

            string line;
            while ((line = Console.ReadLine()) != null)
            {
                string trimmed = line.Trim();
                if (trimmed.Length == 0) continue;
                try
                {
                    string[] parts = SplitArgs(trimmed);
                    string response = ExecuteCommandLine(parts);
                    Console.WriteLine(response);
                }
                catch (Exception ex)
                {
                    Console.WriteLine("{\"ok\":false,\"error\":\"" + EscapeJson(ex.Message) + "\"}");
                }
            }
        }

        private static void GuardLoop()
        {
            while (true)
            {
                if (_guardActive)
                {
                    if ((GetAsyncKeyState(VK_ESCAPE) & 0x8000) != 0)
                    {
                        _guardActive = false;
                        Console.WriteLine("{\"event\":\"ABORT\",\"reason\":\"escape\"}");
                    }
                    else if (!_programmaticMove)
                    {
                        POINT cur;
                        if (GetCursorPos(out cur))
                        {
                            int dx = cur.X - _lastExpectedPos.X;
                            int dy = cur.Y - _lastExpectedPos.Y;
                            if ((dx * dx + dy * dy) > (110 * 110))
                            {
                                _guardActive = false;
                                Console.WriteLine("{\"event\":\"ABORT\",\"reason\":\"manual_mouse\"}");
                            }
                        }
                    }
                }
                Thread.Sleep(15);
            }
        }

        private static string ExecuteCommandLine(string[] args)
        {
            string cmd = args[0].ToLowerInvariant();
            switch (cmd)
            {
                case "ping":
                    return "{\"ok\":true}";
                case "guard_start":
                {
                    POINT startP;
                    if (GetCursorPos(out startP)) _lastExpectedPos = startP;
                    _guardActive = true;
                    return "{\"ok\":true,\"guard\":true}";
                }
                case "guard_stop":
                    _guardActive = false;
                    return "{\"ok\":true,\"guard\":false}";
                case "focus":
                {
                    if (args.Length < 2 || args[1].Length > 65536) return "{\"ok\":false,\"error\":\"Invalid target title\"}";
                    string query = Encoding.UTF8.GetString(Convert.FromBase64String(args[1]));
                    return FocusMatchingWindow(query);
                }
                case "snapshot":
                    return CaptureSnapshot(args.Length > 1 && args[1] == "image");
                case "appshot":
                    return CaptureAppshot();
                case "move":
                {
                    int x, y;
                    if (args.Length < 3 || !int.TryParse(args[1], out x) || !int.TryParse(args[2], out y))
                        return "{\"ok\":false,\"error\":\"Invalid coordinates\"}";
                    int ms = 240;
                    int parsedMs;
                    if (args.Length > 3 && int.TryParse(args[3], out parsedMs)) ms = Math.Max(0, Math.Min(parsedMs, 5000));
                    SmoothMove(x, y, ms);
                    return "{\"ok\":true,\"action\":\"move\",\"x\":" + x + ",\"y\":" + y + "}";
                }
                case "click":
                {
                    int x, y;
                    if (args.Length < 3 || !int.TryParse(args[1], out x) || !int.TryParse(args[2], out y))
                        return "{\"ok\":false,\"error\":\"Invalid coordinates\"}";
                    string btn = args.Length > 3 ? args[3].ToLowerInvariant() : "left";
                    if (btn != "left" && btn != "right" && btn != "middle") btn = "left";
                    SmoothMove(x, y, 200);
                    ClickMouse(btn);
                    return "{\"ok\":true,\"action\":\"click\",\"button\":\"" + EscapeJson(btn) + "\"}";
                }
                case "scroll":
                {
                    int delta;
                    if (args.Length < 2 || !int.TryParse(args[1], out delta))
                        return "{\"ok\":false,\"error\":\"Invalid scroll delta\"}";
                    delta = Math.Max(-2400, Math.Min(2400, delta));
                    ScrollMouse(delta);
                    return "{\"ok\":true,\"action\":\"scroll\",\"delta\":" + delta + "}";
                }
                case "type":
                {
                    if (args.Length < 2 || args[1].Length > 65536) return "{\"ok\":false,\"error\":\"Invalid type payload\"}";
                    string text = Encoding.UTF8.GetString(Convert.FromBase64String(args[1]));
                    TypeUnicode(text);
                    return "{\"ok\":true,\"action\":\"type\"}";
                }
                case "hotkey":
                {
                    if (args.Length < 2 || args[1].Length > 64) return "{\"ok\":false,\"error\":\"Invalid hotkey\"}";
                    SendHotkey(args[1]);
                    return "{\"ok\":true,\"action\":\"hotkey\",\"keys\":\"" + EscapeJson(args[1]) + "\"}";
                }
                case "speak":
                {
                    if (args.Length < 2 || args[1].Length > 65536) return "{\"ok\":false,\"error\":\"Invalid speak payload\"}";
                    string text = Encoding.UTF8.GetString(Convert.FromBase64String(args[1]));
                    SpeakText(text);
                    return "{\"ok\":true,\"action\":\"speak\"}";
                }
                case "stop_speak":
                    StopSpeak();
                    return "{\"ok\":true,\"action\":\"stop_speak\"}";
                default:
                    return "{\"ok\":false,\"error\":\"Unknown command: " + EscapeJson(cmd) + "\"}";
            }
        }

        private static string FocusMatchingWindow(string query)
        {
            string cleanQuery = (query ?? "").Trim().ToLowerInvariant();
            if (cleanQuery.Length == 0)
            {
                return "{\"ok\":false,\"error\":\"Empty window query\"}";
            }

            IntPtr matchedHwnd = IntPtr.Zero;
            string matchedTitle = "";

            EnumWindows((hWnd, lParam) =>
            {
                if (!IsWindowVisible(hWnd)) return true;
                StringBuilder buf = new StringBuilder(256);
                GetWindowText(hWnd, buf, buf.Capacity);
                string title = buf.ToString().Trim();
                if (title.Length == 0) return true;
                if (title.ToLowerInvariant().Contains(cleanQuery))
                {
                    matchedHwnd = hWnd;
                    matchedTitle = title;
                    return false;
                }
                return true;
            }, IntPtr.Zero);

            if (matchedHwnd == IntPtr.Zero)
            {
                return "{\"ok\":false,\"error\":\"No visible window matched query\"}";
            }

            ForceSetForegroundWindow(matchedHwnd);
            Thread.Sleep(120);
            return "{\"ok\":true,\"focusedWindow\":\"" + EscapeJson(matchedTitle) + "\"}";
        }

        private static void ForceSetForegroundWindow(IntPtr targetHwnd)
        {
            if (IsIconic(targetHwnd))
            {
                ShowWindow(targetHwnd, SW_RESTORE);
            }

            IntPtr fgHwnd = GetForegroundWindow();
            uint unusedPid;
            uint fgThread = fgHwnd != IntPtr.Zero ? GetWindowThreadProcessId(fgHwnd, out unusedPid) : 0;
            uint curThread = GetCurrentThreadId();

            bool attached = false;
            try
            {
                if (fgThread != 0 && fgThread != curThread)
                {
                    attached = AttachThreadInput(curThread, fgThread, true);
                }
                BringWindowToTop(targetHwnd);
                SetForegroundWindow(targetHwnd);
            }
            finally
            {
                if (attached)
                {
                    AttachThreadInput(curThread, fgThread, false);
                }
            }
        }

        private static void SmoothMove(int targetX, int targetY, int durationMs)
        {
            POINT start;
            if (!GetCursorPos(out start)) return;
            bool guardWasActive = _guardActive;
            _programmaticMove = true;
            try
            {
                int steps = Math.Max(8, durationMs / 12);
                int delay = Math.Max(4, durationMs / steps);
                for (int i = 1; i <= steps; i++)
                {
                    if (guardWasActive && !_guardActive) break;
                    double t = (double)i / steps;
                    double eased = 1.0 - Math.Pow(1.0 - t, 2.0);
                    int cx = (int)Math.Round(start.X + (targetX - start.X) * eased);
                    int cy = (int)Math.Round(start.Y + (targetY - start.Y) * eased);
                    MoveAbsolute(cx, cy);
                    _lastExpectedPos = new POINT { X = cx, Y = cy };
                    Thread.Sleep(delay);
                }
            }
            finally
            {
                _programmaticMove = false;
            }
        }

        private static void MoveAbsolute(int x, int y)
        {
            int vLeft = GetSystemMetrics(SM_XVIRTUALSCREEN);
            int vTop = GetSystemMetrics(SM_YVIRTUALSCREEN);
            int vWidth = Math.Max(1, GetSystemMetrics(SM_CXVIRTUALSCREEN));
            int vHeight = Math.Max(1, GetSystemMetrics(SM_CYVIRTUALSCREEN));

            long nx = (long)((double)(x - vLeft) * 65535.0 / vWidth);
            long ny = (long)((double)(y - vTop) * 65535.0 / vHeight);

            INPUT[] inputs = new INPUT[1];
            inputs[0].type = INPUT_MOUSE;
            inputs[0].u.mi = new MOUSEINPUT
            {
                dx = (int)nx,
                dy = (int)ny,
                mouseData = 0,
                dwFlags = MOUSEEVENTF_MOVE | MOUSEEVENTF_ABSOLUTE | MOUSEEVENTF_VIRTUALDESK,
                time = 0,
                dwExtraInfo = IntPtr.Zero
            };
            SendInput(1, inputs, Marshal.SizeOf(typeof(INPUT)));
        }

        private static void ClickMouse(string btn)
        {
            if (btn == "right")
            {
                SendMouseFlag(MOUSEEVENTF_RIGHTDOWN);
                Thread.Sleep(25);
                SendMouseFlag(MOUSEEVENTF_RIGHTUP);
                return;
            }

            SendMouseFlag(MOUSEEVENTF_LEFTDOWN);
            Thread.Sleep(25);
            SendMouseFlag(MOUSEEVENTF_LEFTUP);
            if (btn == "double")
            {
                Thread.Sleep(60);
                SendMouseFlag(MOUSEEVENTF_LEFTDOWN);
                Thread.Sleep(25);
                SendMouseFlag(MOUSEEVENTF_LEFTUP);
            }
        }

        private static void SendMouseFlag(uint flag)
        {
            INPUT[] inputs = new INPUT[1];
            inputs[0].type = INPUT_MOUSE;
            inputs[0].u.mi = new MOUSEINPUT { dwFlags = flag };
            SendInput(1, inputs, Marshal.SizeOf(typeof(INPUT)));
        }

        private static void ScrollMouse(int delta)
        {
            INPUT[] inputs = new INPUT[1];
            inputs[0].type = INPUT_MOUSE;
            inputs[0].u.mi = new MOUSEINPUT { dwFlags = MOUSEEVENTF_WHEEL, mouseData = delta };
            SendInput(1, inputs, Marshal.SizeOf(typeof(INPUT)));
        }

        private static void TypeUnicode(string text)
        {
            for (int i = 0; i < text.Length; i++)
            {
                char ch = text[i];
                if (ch == '\r') continue;
                if (ch == '\n')
                {
                    INPUT[] enterInputs = new INPUT[2];
                    enterInputs[0].type = INPUT_KEYBOARD;
                    enterInputs[0].u.ki = new KEYBDINPUT { wVk = VK_RETURN, dwFlags = 0 };
                    enterInputs[1].type = INPUT_KEYBOARD;
                    enterInputs[1].u.ki = new KEYBDINPUT { wVk = VK_RETURN, dwFlags = KEYEVENTF_KEYUP };
                    SendInput(2, enterInputs, Marshal.SizeOf(typeof(INPUT)));
                    Thread.Sleep(8);
                    continue;
                }

                INPUT[] inputs = new INPUT[2];
                inputs[0].type = INPUT_KEYBOARD;
                inputs[0].u.ki = new KEYBDINPUT { wVk = 0, wScan = ch, dwFlags = KEYEVENTF_UNICODE };
                inputs[1].type = INPUT_KEYBOARD;
                inputs[1].u.ki = new KEYBDINPUT { wVk = 0, wScan = ch, dwFlags = KEYEVENTF_UNICODE | KEYEVENTF_KEYUP };
                SendInput(2, inputs, Marshal.SizeOf(typeof(INPUT)));
                Thread.Sleep(5);
            }
        }

        private static void SendHotkey(string combo)
        {
            string[] tokens = combo.Split('+');
            List<ushort> vks = new List<ushort>();
            foreach (string raw in tokens)
            {
                string key = raw.Trim().ToLowerInvariant();
                vks.Add(MapKey(key));
            }
            if (vks.Count == 0) return;

            INPUT[] inputs = new INPUT[vks.Count * 2];
            for (int i = 0; i < vks.Count; i++)
            {
                inputs[i].type = INPUT_KEYBOARD;
                inputs[i].u.ki = new KEYBDINPUT { wVk = vks[i], dwFlags = 0 };
            }
            for (int i = 0; i < vks.Count; i++)
            {
                inputs[vks.Count + i].type = INPUT_KEYBOARD;
                inputs[vks.Count + i].u.ki = new KEYBDINPUT { wVk = vks[vks.Count - 1 - i], dwFlags = KEYEVENTF_KEYUP };
            }
            SendInput((uint)inputs.Length, inputs, Marshal.SizeOf(typeof(INPUT)));
        }

        private static ushort MapKey(string k)
        {
            switch (k)
            {
                case "ctrl": case "control": return 0x11;
                case "alt": return 0x12;
                case "shift": return 0x10;
                case "win": case "meta": return 0x5B;
                case "enter": case "return": return 0x0D;
                case "tab": return 0x09;
                case "esc": case "escape": return 0x1B;
                case "space": return 0x20;
                case "backspace": return 0x08;
                case "delete": return 0x2E;
                case "up": return 0x26;
                case "down": return 0x28;
                case "left": return 0x25;
                case "right": return 0x27;
                default:
                    if (k.Length == 1)
                    {
                        char c = char.ToUpperInvariant(k[0]);
                        return (ushort)c;
                    }
                    return 0x20;
            }
        }

        private static void SpeakText(string text)
        {
            lock (_speechLock)
            {
                if (_synthesizer == null)
                {
                    _synthesizer = new SpeechSynthesizer();
                    _synthesizer.SetOutputToDefaultAudioDevice();
                }
                _synthesizer.SpeakAsyncCancelAll();
                _synthesizer.SpeakAsync(text);
            }
        }

        private static void StopSpeak()
        {
            lock (_speechLock)
            {
                if (_synthesizer != null)
                {
                    _synthesizer.SpeakAsyncCancelAll();
                }
            }
        }

        private static string CaptureSnapshot(bool includeImage)
        {
            IntPtr fg = GetForegroundWindow();
            StringBuilder sbTitle = new StringBuilder(256);
            GetWindowText(fg, sbTitle, sbTitle.Capacity);
            string activeTitle = sbTitle.ToString();

            RECT fgRect = new RECT();
            bool hasFgRect = fg != IntPtr.Zero && GetWindowRect(fg, out fgRect);

            POINT cursor;
            GetCursorPos(out cursor);

            List<string> windows = new List<string>();
            EnumWindows((hWnd, lParam) =>
            {
                if (!IsWindowVisible(hWnd)) return true;
                StringBuilder buf = new StringBuilder(160);
                GetWindowText(hWnd, buf, buf.Capacity);
                string t = buf.ToString().Trim();
                if (t.Length > 0 && windows.Count < 18)
                {
                    windows.Add("\"" + EscapeJson(t) + "\"");
                }
                return true;
            }, IntPtr.Zero);

            List<string> controlsJson = new List<string>();
            try
            {
                if (fg != IntPtr.Zero)
                {
                    AutomationElement root = AutomationElement.FromHandle(fg);
                    if (root != null)
                    {
                        AutomationElementCollection children = root.FindAll(
                            TreeScope.Subtree,
                            new PropertyCondition(AutomationElement.IsOffscreenProperty, false)
                        );
                        int scanLimit = Math.Min(children.Count, 240);
                        for (int i = 0; i < scanLimit && controlsJson.Count < 40; i++)
                        {
                            AutomationElement el = children[i];
                            string name = (el.Current.Name ?? "").Trim();
                            string ctrlType = el.Current.ControlType != null ? el.Current.ControlType.ProgrammaticName : "";
                            string autoId = (el.Current.AutomationId ?? "").Trim();
                            bool enabled = el.Current.IsEnabled;
                            System.Windows.Rect r = el.Current.BoundingRectangle;

                            bool isInteractive =
                                ctrlType == "ControlType.Button" ||
                                ctrlType == "ControlType.Edit" ||
                                ctrlType == "ControlType.ComboBox" ||
                                ctrlType == "ControlType.CheckBox" ||
                                ctrlType == "ControlType.MenuItem" ||
                                ctrlType == "ControlType.TabItem" ||
                                ctrlType == "ControlType.Hyperlink" ||
                                ctrlType == "ControlType.ListItem";

                            if ((name.Length == 0 && autoId.Length == 0 && !isInteractive) || r.IsEmpty || r.Width <= 2 || r.Height <= 2)
                            {
                                continue;
                            }

                            int cx = (int)(r.Left + r.Width / 2);
                            int cy = (int)(r.Top + r.Height / 2);
                            string label = name.Length > 0 ? name : (autoId.Length > 0 ? autoId : ctrlType.Replace("ControlType.", ""));
                            controlsJson.Add(
                                "{\"name\":\"" + EscapeJson(label) +
                                "\",\"type\":\"" + EscapeJson(ctrlType.Replace("ControlType.", "")) +
                                "\",\"automationId\":\"" + EscapeJson(autoId) +
                                "\",\"enabled\":" + (enabled ? "true" : "false") +
                                ",\"x\":" + cx + ",\"y\":" + cy +
                                ",\"w\":" + (int)r.Width + ",\"h\":" + (int)r.Height + "}"
                            );
                        }
                    }
                }
            }
            catch (Exception uiaEx)
            {
                Console.Error.WriteLine("[KimaControl] UIA control scan skipped: " + uiaEx.Message);
            }

            string imageField = "";
            if (includeImage)
            {
                try
                {
                    string b64 = CapturePrimaryPngBase64();
                    imageField = ",\"imageBase64\":\"" + b64 + "\"";
                }
                catch (Exception imgEx)
                {
                    Console.Error.WriteLine("[KimaControl] Screen capture failed: " + imgEx.Message);
                }
            }

            Rectangle bounds = Screen.PrimaryScreen.Bounds;
            string boundsField = hasFgRect
                ? ",\"activeBounds\":{\"left\":" + fgRect.Left + ",\"top\":" + fgRect.Top + ",\"right\":" + fgRect.Right + ",\"bottom\":" + fgRect.Bottom + "}"
                : "";

            return "{\"ok\":true,\"activeWindow\":\"" + EscapeJson(activeTitle) + "\"" +
                   boundsField +
                   ",\"cursor\":{\"x\":" + cursor.X + ",\"y\":" + cursor.Y + "}" +
                   ",\"screen\":{\"width\":" + bounds.Width + ",\"height\":" + bounds.Height + "}" +
                   ",\"windows\":[" + string.Join(",", windows.ToArray()) + "]" +
                   ",\"controls\":[" + string.Join(",", controlsJson.ToArray()) + "]" +
                   imageField + "}";
        }

        private static string CaptureAppshot()
        {
            IntPtr fg = GetForegroundWindow();
            StringBuilder sbTitle = new StringBuilder(256);
            if (fg != IntPtr.Zero) GetWindowText(fg, sbTitle, sbTitle.Capacity);
            string windowTitle = sbTitle.ToString().Trim();
            if (windowTitle.Length == 0) windowTitle = "Active Windows Screen";

            RECT fgRect = new RECT();
            bool hasFg = fg != IntPtr.Zero && GetWindowRect(fg, out fgRect);
            Rectangle captureRect = Screen.PrimaryScreen.Bounds;
            if (hasFg && (fgRect.Right - fgRect.Left) >= 80 && (fgRect.Bottom - fgRect.Top) >= 80)
            {
                Rectangle virt = new Rectangle(
                    GetSystemMetrics(SM_XVIRTUALSCREEN),
                    GetSystemMetrics(SM_YVIRTUALSCREEN),
                    Math.Max(1, GetSystemMetrics(SM_CXVIRTUALSCREEN)),
                    Math.Max(1, GetSystemMetrics(SM_CYVIRTUALSCREEN))
                );
                Rectangle candidate = new Rectangle(
                    fgRect.Left,
                    fgRect.Top,
                    fgRect.Right - fgRect.Left,
                    fgRect.Bottom - fgRect.Top
                );
                Rectangle clipped = Rectangle.Intersect(virt, candidate);
                if (clipped.Width >= 80 && clipped.Height >= 80)
                {
                    captureRect = clipped;
                }
            }

            List<string> uiTexts = new List<string>();
            HashSet<string> seenTexts = new HashSet<string>();
            List<string> controlsJson = new List<string>();
            try
            {
                if (fg != IntPtr.Zero)
                {
                    AutomationElement root = AutomationElement.FromHandle(fg);
                    if (root != null)
                    {
                        AutomationElementCollection children = root.FindAll(
                            TreeScope.Subtree,
                            new PropertyCondition(AutomationElement.IsOffscreenProperty, false)
                        );
                        int limit = Math.Min(children.Count, 260);
                        for (int i = 0; i < limit && uiTexts.Count < 35; i++)
                        {
                            AutomationElement el = children[i];
                            string name = (el.Current.Name ?? "").Trim();
                            if (name.Length < 2 || name.Length > 180) continue;
                            if (seenTexts.Add(name))
                            {
                                uiTexts.Add("\"" + EscapeJson(name) + "\"");
                                string ctrlType = el.Current.ControlType != null ? el.Current.ControlType.ProgrammaticName.Replace("ControlType.", "") : "Control";
                                System.Windows.Rect r = el.Current.BoundingRectangle;
                                if (!r.IsEmpty && controlsJson.Count < 24)
                                {
                                    controlsJson.Add(
                                        "{\"name\":\"" + EscapeJson(name) + "\",\"type\":\"" + EscapeJson(ctrlType) +
                                        "\",\"x\":" + (int)(r.Left + r.Width / 2) + ",\"y\":" + (int)(r.Top + r.Height / 2) + "}"
                                    );
                                }
                            }
                        }
                    }
                }
            }
            catch (Exception uiaEx)
            {
                Console.Error.WriteLine("[KimaControl] Appshot UIA scan skipped: " + uiaEx.Message);
            }

            string imageB64 = "";
            try
            {
                using (Bitmap bmp = new Bitmap(captureRect.Width, captureRect.Height, PixelFormat.Format32bppArgb))
                {
                    using (Graphics g = Graphics.FromImage(bmp))
                    {
                        g.CopyFromScreen(captureRect.Location, Point.Empty, captureRect.Size, CopyPixelOperation.SourceCopy);
                    }
                    using (MemoryStream ms = new MemoryStream())
                    {
                        bmp.Save(ms, ImageFormat.Png);
                        imageB64 = Convert.ToBase64String(ms.ToArray());
                    }
                }
            }
            catch (Exception capEx)
            {
                return "{\"ok\":false,\"error\":\"" + EscapeJson(capEx.Message) + "\"}";
            }

            return "{\"ok\":true,\"windowTitle\":\"" + EscapeJson(windowTitle) +
                   "\",\"width\":" + captureRect.Width +
                   ",\"height\":" + captureRect.Height +
                   ",\"uiTexts\":[" + string.Join(",", uiTexts.ToArray()) +
                   "],\"controls\":[" + string.Join(",", controlsJson.ToArray()) +
                   "],\"imageBase64\":\"" + imageB64 + "\"}";
        }

        private static string CapturePrimaryPngBase64()
        {
            Rectangle bounds = Screen.PrimaryScreen.Bounds;
            using (Graphics g0 = Graphics.FromHwnd(IntPtr.Zero))
            {
                IntPtr hdc = g0.GetHdc();
                int lw = GetDeviceCaps(hdc, 8);
                int pw = GetDeviceCaps(hdc, 118);
                g0.ReleaseHdc(hdc);
                float scale = lw > 0 ? (float)pw / lw : 1f;
                if (Math.Abs(scale - 1f) > 0.01f)
                {
                    bounds = new Rectangle(bounds.X, bounds.Y, (int)(bounds.Width * scale), (int)(bounds.Height * scale));
                }
            }

            using (Bitmap bmp = new Bitmap(bounds.Width, bounds.Height, PixelFormat.Format32bppArgb))
            {
                using (Graphics g = Graphics.FromImage(bmp))
                {
                    g.CopyFromScreen(bounds.Location, Point.Empty, bounds.Size, CopyPixelOperation.SourceCopy);
                }
                using (MemoryStream ms = new MemoryStream())
                {
                    bmp.Save(ms, ImageFormat.Png);
                    return Convert.ToBase64String(ms.ToArray());
                }
            }
        }

        private static string[] SplitArgs(string line)
        {
            List<string> list = new List<string>();
            StringBuilder current = new StringBuilder();
            bool inQuotes = false;
            foreach (char c in line)
            {
                if (c == '"') { inQuotes = !inQuotes; continue; }
                if (char.IsWhiteSpace(c) && !inQuotes)
                {
                    if (current.Length > 0) { list.Add(current.ToString()); current.Clear(); }
                }
                else current.Append(c);
            }
            if (current.Length > 0) list.Add(current.ToString());
            return list.ToArray();
        }

        private static string EscapeJson(string s)
        {
            if (string.IsNullOrEmpty(s)) return "";
            return s.Replace("\\", "\\\\").Replace("\"", "\\\"").Replace("\r", "").Replace("\n", " ");
        }
    }
}
