using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Interop;
using Microsoft.Win32;

namespace MdReader;

/// <summary>Darkens the window frame when Windows is set to the dark app theme.</summary>
internal static class TitleBar
{
    private const int UseImmersiveDarkMode = 20;

    [DllImport("dwmapi.dll")]
    private static extern int DwmSetWindowAttribute(IntPtr window, int attribute, ref int value, int size);

    public static void FollowSystemTheme(Window window)
    {
        var light = Registry.GetValue(@"HKEY_CURRENT_USER\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize", "AppsUseLightTheme", 1);
        var dark = light is 0 ? 1 : 0;
        // The return value is ignored on purpose: an older Windows simply keeps the light frame.
        _ = DwmSetWindowAttribute(new WindowInteropHelper(window).Handle, UseImmersiveDarkMode, ref dark, sizeof(int));
    }
}
