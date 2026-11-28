// Build with the Windows .NET Framework C# compiler. No external packages.
using System;
using System.Management;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

internal static class WindowSize {
  private static bool diagnostics;
  private delegate bool EnumProc(IntPtr handle, IntPtr parameter);
  [StructLayout(LayoutKind.Sequential)] private struct Rect { public int Left, Top, Right, Bottom; }
  [StructLayout(LayoutKind.Sequential)] private struct MonitorInfo { public int Size; public Rect Monitor, Work; public uint Flags; }
  [DllImport("user32.dll")] private static extern bool EnumWindows(EnumProc callback, IntPtr parameter);
  [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr handle, out uint process);
  [DllImport("user32.dll")] private static extern bool IsWindowVisible(IntPtr handle);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] private static extern int GetClassName(IntPtr handle, StringBuilder name, int count);
  [DllImport("user32.dll")] private static extern bool GetWindowRect(IntPtr handle, out Rect rect);
  [DllImport("user32.dll")] private static extern IntPtr MonitorFromWindow(IntPtr handle, uint flags);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] private static extern bool GetMonitorInfo(IntPtr monitor, ref MonitorInfo info);
  [DllImport("user32.dll")] private static extern uint GetDpiForWindow(IntPtr handle);
  [DllImport("user32.dll")] private static extern bool SetProcessDpiAwarenessContext(IntPtr context);
  [DllImport("shcore.dll")] private static extern int GetDpiForMonitor(IntPtr monitor, int type, out uint x, out uint y);
  [DllImport("user32.dll")] private static extern IntPtr SetThreadDpiAwarenessContext(IntPtr context);
  [DllImport("user32.dll")] private static extern bool IsZoomed(IntPtr handle);
  [DllImport("user32.dll")] private static extern bool ShowWindowAsync(IntPtr handle, int command);
  [DllImport("user32.dll", SetLastError=true)] private static extern bool SetWindowPos(IntPtr handle, IntPtr after, int x, int y, int width, int height, uint flags);

  private static uint DesktopAncestor(uint process) {
    uint desktop = 0;
    for (int depth = 0; depth < 20 && process != 0; depth++) {
      using (var search = new ManagementObjectSearcher("SELECT Name,CommandLine,ParentProcessId FROM Win32_Process WHERE ProcessId=" + process))
      using (var rows = search.Get()) {
        bool found = false;
        foreach (ManagementObject row in rows) {
          found = true;
          if (String.Equals(Convert.ToString(row["Name"]), "DeepSeek Harness.exe", StringComparison.OrdinalIgnoreCase)
              && !Convert.ToString(row["CommandLine"]).Contains("--type=")) desktop = process;
          process = Convert.ToUInt32(row["ParentProcessId"]);
          break;
        }
        if (!found) break;
      }
    }
    if (desktop == 0) throw new InvalidOperationException("No owning DSH Desktop process");
    return desktop;
  }
  private static IntPtr Find(uint process) {
    IntPtr best = IntPtr.Zero; long area = 0;
    EnumWindows(delegate(IntPtr handle, IntPtr parameter) {
      uint owner; GetWindowThreadProcessId(handle, out owner);
      if (owner != process) return true;
      var name = new StringBuilder(256); GetClassName(handle, name, name.Capacity);
      if (diagnostics) Console.Error.WriteLine("class=" + name + ";visible=" + IsWindowVisible(handle));
      // Desktop creates its main window hidden during boot. Resize it before
      // it becomes visible, without showing it or taking focus.
      if (name.ToString() != "Chrome_WidgetWin_1") return true;
      Rect bounds; if (!GetWindowRect(handle, out bounds)) return true;
      long size = (long)(bounds.Right-bounds.Left)*(bounds.Bottom-bounds.Top);
      if (size > area) { area = size; best = handle; }
      return true;
    }, IntPtr.Zero);
    return best;
  }
  private static void Report(Rect bounds, double scale, bool clamped) {
    Console.WriteLine("{\"ok\":true,\"width\":" + (int)Math.Round((bounds.Right-bounds.Left)/scale)
      + ",\"height\":" + (int)Math.Round((bounds.Bottom-bounds.Top)/scale)
      + ",\"clamped\":" + (clamped ? "true" : "false") + "}");
  }
  private static int Main(string[] args) {
    try {
      uint host = 0; int width = 0, height = 0; bool inspect = false;
      for (int i = 0; i < args.Length; i++) {
        if (args[i] == "-InspectOnly") { inspect = true; continue; }
        string key = args[i]; if (++i >= args.Length) throw new ArgumentException();
        if (key == "-HostProcessId") host = UInt32.Parse(args[i]);
        else if (key == "-Width") width = Int32.Parse(args[i]);
        else if (key == "-Height") height = Int32.Parse(args[i]);
        else throw new ArgumentException();
      }
      if (host == 0 || width < 520 || width > 7680 || height < 600 || height > 4320) throw new ArgumentException();
      uint desktop = DesktopAncestor(host);
      SetProcessDpiAwarenessContext(new IntPtr(-4));
      diagnostics = inspect;
      if (diagnostics) Console.Error.WriteLine("desktop=" + desktop);
      IntPtr previous = SetThreadDpiAwarenessContext(new IntPtr(-4));
      try {
        IntPtr handle; DateTime deadline = DateTime.UtcNow.AddSeconds(5);
        while ((handle = Find(desktop)) == IntPtr.Zero && DateTime.UtcNow < deadline) { diagnostics = false; Thread.Sleep(100); }
        if (handle == IntPtr.Zero) throw new InvalidOperationException("No visible DSH window");
        Rect bounds; if (!GetWindowRect(handle, out bounds)) throw new InvalidOperationException("Read failed");
        IntPtr currentMonitor = MonitorFromWindow(handle, 2);
        uint dpiX, dpiY;
        double scale = Math.Max(1, (GetDpiForMonitor(currentMonitor, 0, out dpiX, out dpiY) == 0 ? dpiX : GetDpiForWindow(handle))/96.0);
        if (inspect) { Report(bounds, scale, false); return 0; }
        var monitor = new MonitorInfo(); monitor.Size = Marshal.SizeOf(monitor);
        if (!GetMonitorInfo(currentMonitor, ref monitor)) throw new InvalidOperationException("Monitor unavailable");
        int targetWidth = Math.Min((int)Math.Round(width*scale), monitor.Work.Right-monitor.Work.Left);
        int targetHeight = Math.Min((int)Math.Round(height*scale), monitor.Work.Bottom-monitor.Work.Top);
        if (IsZoomed(handle)) { ShowWindowAsync(handle, 9); Thread.Sleep(100); }
        int x = monitor.Work.Left+(monitor.Work.Right-monitor.Work.Left-targetWidth)/2;
        int y = monitor.Work.Top+(monitor.Work.Bottom-monitor.Work.Top-targetHeight)/2;
        // SWP_NOZORDER | SWP_NOACTIVATE: do not raise or focus the window.
        if (!SetWindowPos(handle, IntPtr.Zero, x, y, targetWidth, targetHeight, 20)) throw new InvalidOperationException("Resize rejected");
        Thread.Sleep(100);
        if (!GetWindowRect(handle, out bounds)) throw new InvalidOperationException("Verification failed");
        if (Math.Abs(bounds.Right-bounds.Left-targetWidth) > 2 || Math.Abs(bounds.Bottom-bounds.Top-targetHeight) > 2)
          throw new InvalidOperationException("Window constraints prevented resizing");
        Report(bounds, scale, targetWidth < width*scale || targetHeight < height*scale);
        return 0;
      } finally { SetThreadDpiAwarenessContext(previous); }
    } catch (Exception error) {
      Console.Error.WriteLine(error.Message);
      return 1;
    }
  }
}
