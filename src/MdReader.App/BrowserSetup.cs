using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.Wpf;

namespace MdReader;

/// <summary>Creates the locked down WebView2: local content only, no navigation away from it.</summary>
internal static class BrowserSetup
{
    private const string AppHost = "app.mdreader.example";
    private const string AssetFilter = "https://doc.mdreader.example/*";

    public const string AppOrigin = "https://" + AppHost + "/";
    public const string PageUrl = AppOrigin + "index.html";

    private static readonly string[] EditingMenuItems =
        ["undo", "redo", "cut", "copy", "paste", "pasteAndMatchStyle", "selectAll", "copyLinkLocation"];

    public static async Task InitializeAsync(WebView2 browser, DocumentSession session)
    {
        var data = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "md-reader", "webview2");
        // The browser draws the context menu; without this it would follow the language of Windows.
        var options = new CoreWebView2EnvironmentOptions { Language = "en-US" };
        var environment = await CoreWebView2Environment.CreateAsync(browserExecutableFolder: null, userDataFolder: data, options);
        await browser.EnsureCoreWebView2Async(environment);

        var core = browser.CoreWebView2;
        Restrict(core.Settings);
        core.SetVirtualHostNameToFolderMapping(AppHost, Path.Combine(AppContext.BaseDirectory, "web"), CoreWebView2HostResourceAccessKind.DenyCors);
        core.AddWebResourceRequestedFilter(AssetFilter, CoreWebView2WebResourceContext.All);
        core.WebResourceRequested += (_, request) => ServeImage(environment, session, request);
        core.NavigationStarting += (_, navigation) => navigation.Cancel = navigation.Uri != PageUrl;
        core.FrameNavigationStarting += (_, navigation) => navigation.Cancel = true;
        core.NewWindowRequested += (_, request) =>
        {
            request.Handled = true;
            OpenExternal(request.Uri);
        };
        core.PermissionRequested += (_, request) => request.State = CoreWebView2PermissionState.Deny;
        core.DownloadStarting += (_, download) => download.Cancel = true;
        core.ContextMenuRequested += (_, menu) => KeepEditingItems(menu.MenuItems);
    }

    public static void OpenExternal(string url)
    {
        if (LinkPolicy.AllowedExternal(url) is not { } uri)
        {
            return;
        }

        try
        {
            using var process = Process.Start(new ProcessStartInfo(uri.AbsoluteUri) { UseShellExecute = true });
        }
        catch (Win32Exception)
        {
            System.Windows.MessageBox.Show("No program is available to open the link.", "MD Reader");
        }
    }

    private static void Restrict(CoreWebView2Settings settings)
    {
        settings.AreDevToolsEnabled = false;
        // Reload, browser search and printing would compete with the editor's own shortcuts.
        settings.AreBrowserAcceleratorKeysEnabled = false;
        settings.AreHostObjectsAllowed = false;
        settings.IsStatusBarEnabled = false;
        settings.IsPasswordAutosaveEnabled = false;
        settings.IsGeneralAutofillEnabled = false;
        settings.IsSwipeNavigationEnabled = false;
    }

    private static void ServeImage(CoreWebView2Environment environment, DocumentSession session, CoreWebView2WebResourceRequestedEventArgs request)
    {
        request.Response = environment.CreateWebResourceResponse(null, 404, "Not Found", "");
        try
        {
            var query = new Uri(request.Request.Uri).Query;
            var relative = query.StartsWith("?p=", StringComparison.Ordinal) ? Uri.UnescapeDataString(query[3..]) : null;
            if (ImagePathResolver.Resolve(session.Path, relative) is not { } image)
            {
                return;
            }

            var content = new MemoryStream(File.ReadAllBytes(image.Path));
            var headers = $"Content-Type: {image.ContentType}\nX-Content-Type-Options: nosniff\nContent-Security-Policy: default-src 'none'; style-src 'unsafe-inline'\nCache-Control: no-store";
            request.Response = environment.CreateWebResourceResponse(content, 200, "OK", headers);
        }
        catch (Exception exception) when (exception is IOException or UnauthorizedAccessException or UriFormatException
            or ArgumentException or NotSupportedException)
        {
            // The picture stays missing, which the preview shows with its alternative text.
        }
    }

    private static void KeepEditingItems(IList<CoreWebView2ContextMenuItem> items)
    {
        for (var i = items.Count - 1; i >= 0; i--)
        {
            if (!EditingMenuItems.Contains(items[i].Name))
            {
                items.RemoveAt(i);
            }
        }
    }
}
