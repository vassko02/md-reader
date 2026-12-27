using System.ComponentModel;
using System.IO;
using System.Windows;
using Microsoft.Web.WebView2.Core;

namespace MdReader;

public partial class MainWindow : Window
{
    private static readonly string[] DroppableExtensions = [".md", ".markdown", ".mdown", ".mkd", ".txt"];

    private readonly DocumentSession _session = new();
    private readonly DocumentWorkflow _workflow;
    private readonly EditorBridge _editor;
    private readonly FileWatch _watch;
    private readonly ReloadBudget _reloads = new();
    private readonly string? _startupPath;
    private bool _busy;
    private bool _closeConfirmed;

    public MainWindow(string? startupPath)
    {
        InitializeComponent();
        _startupPath = startupPath;
        _editor = new EditorBridge(Browser, _session);
        _workflow = new DocumentWorkflow(_session, new WindowUi(this, _editor, OnDocumentChanged));
        _watch = new FileWatch(() => Dispatcher.BeginInvoke(CheckExternalChange));
        Activated += (_, _) => CheckExternalChange();
        SourceInitialized += (_, _) => TitleBar.FollowSystemTheme(this);
        Loaded += async (_, _) => await StartBrowserAsync();
    }

    public bool HasUnsavedChanges => _session.IsModified(_editor.LastText);

    private async Task StartBrowserAsync()
    {
        try
        {
            await BrowserSetup.InitializeAsync(Browser, _session);
        }
        catch (Exception exception) when (exception is WebView2RuntimeNotFoundException or IOException or System.Runtime.InteropServices.COMException)
        {
            MessageBox.Show(this, "The Microsoft Edge WebView2 runtime could not be started.", Title, MessageBoxButton.OK, MessageBoxImage.Error);
            _closeConfirmed = true;
            Close();
            return;
        }

        Browser.CoreWebView2.WebMessageReceived += OnWebMessage;
        Browser.CoreWebView2.ProcessFailed += (_, failure) => Dispatcher.BeginInvoke(() => Recover(failure.ProcessFailedKind));
        Browser.CoreWebView2.Navigate(BrowserSetup.PageUrl);
        Browser.Focus();
    }

    private void OnWebMessage(object? sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        if (!e.Source.StartsWith(BrowserSetup.AppOrigin, StringComparison.OrdinalIgnoreCase))
        {
            return;
        }

        switch (WebMessage.Parse(e.WebMessageAsJson))
        {
            case WebMessage.Ready:
                // Not through Run: a reload during another operation must still get its text back.
                Dispatcher.BeginInvoke(StartDocument);
                break;
            case WebMessage.Changed changed:
                _editor.Accept(changed.DocumentId, changed.Text);
                UpdateTitle();
                break;
            case WebMessage.Content content:
                _editor.Complete(content);
                break;
            case WebMessage.Command command:
                Run(() => ExecuteAsync(command.Name));
                break;
            case WebMessage.OpenExternal link:
                BrowserSetup.OpenExternal(link.Url);
                break;
            case WebMessage.Drop when e.AdditionalObjects is [CoreWebView2File file]:
                OpenDropped(file.Path);
                break;
        }
    }

    private void StartDocument()
    {
        if (_session.Id > 0)
        {
            // The page was reloaded after a crash: give it back the text it last reported.
            _editor.Show(_session, _editor.LastText, "The viewer restarted. Check the content before saving.");
            return;
        }

        _session.New();
        _editor.Show(_session, _session.EditorText, null);
        OnDocumentChanged();
        if (_startupPath is not null)
        {
            _workflow.Load(_startupPath);
        }
    }

    private Task ExecuteAsync(EditorCommand command) => command switch
    {
        EditorCommand.New => _workflow.NewAsync(),
        EditorCommand.Open => _workflow.OpenAsync(),
        EditorCommand.Save => _workflow.SaveAsync(),
        _ => _workflow.SaveAsAsync(),
    };

    private void OpenDropped(string path)
    {
        if (DroppableExtensions.Contains(Path.GetExtension(path), StringComparer.OrdinalIgnoreCase))
        {
            Run(() => _workflow.OpenAsync(path));
        }
        else
        {
            _editor.Notify("Only Markdown or text files can be opened.");
        }
    }

    private void CheckExternalChange()
    {
        if (!_closeConfirmed && _session.Path is not null)
        {
            Run(_workflow.CheckExternalChangeAsync);
        }
    }

    /// <summary>
    /// Runs one document operation at a time. It is queued because WebView2 does not allow modal
    /// dialogs inside its event handlers.
    /// </summary>
    private void Run(Func<Task> operation) => Dispatcher.BeginInvoke(async () =>
    {
        if (_busy)
        {
            return;
        }

        _busy = true;
        try
        {
            await operation();
        }
        finally
        {
            _busy = false;
            UpdateTitle();
        }
    });

    private void OnDocumentChanged()
    {
        _watch.Follow(_session.Path);
        UpdateTitle();
    }

    private void UpdateTitle() => Title = $"{(HasUnsavedChanges ? "● " : "")}{_session.Name} – MD Reader";

    /// <summary>Other WebView2 processes restart by themselves; these two take the editor down with them.</summary>
    private void Recover(CoreWebView2ProcessFailedKind failure)
    {
        if (failure == CoreWebView2ProcessFailedKind.RenderProcessExited)
        {
            if (_reloads.TryTake())
            {
                Browser.CoreWebView2.Reload();
            }
            else
            {
                GiveUpOnRenderer();
            }
        }
        else if (failure == CoreWebView2ProcessFailedKind.BrowserProcessExited)
        {
            Warn($"The viewer stopped, so the application will close.{KeepUnsavedText()}");
            _closeConfirmed = true;
            Close();
        }
    }

    /// <summary>The window stays open, so that closing it still offers to save the text.</summary>
    private void GiveUpOnRenderer()
    {
        _editor.PageLost = true;
        Warn($"The viewer stopped several times, so it is not reloaded again. Close the application; you can save the unsaved text when closing.{KeepUnsavedText()}");
    }

    private string KeepUnsavedText()
    {
        if (!HasUnsavedChanges)
        {
            return "";
        }

        try
        {
            return $"\nCopy of the unsaved text: {RecoveryCopy.Save(_session, _editor.LastText)}";
        }
        catch (Exception exception) when (exception is IOException or UnauthorizedAccessException)
        {
            return "\nNo copy of the unsaved text could be made.";
        }
    }

    private void Warn(string message) =>
        MessageBox.Show(this, message, "MD Reader", MessageBoxButton.OK, MessageBoxImage.Warning);

    protected override void OnClosing(CancelEventArgs e)
    {
        base.OnClosing(e);
        if (_closeConfirmed || _session.Id == 0)
        {
            return;
        }

        e.Cancel = true;
        Run(async () =>
        {
            if (await _workflow.ConfirmDiscardAsync())
            {
                _closeConfirmed = true;
                _watch.Dispose();
                Close();
            }
        });
    }
}
