using System.Security;
using System.Text;

namespace MdReader;

public enum UnsavedChoice { Save, Discard, Cancel }

public enum ConflictChoice { Overwrite, SaveAs, Cancel }

public interface IDocumentUi
{
    /// <exception cref="TimeoutException">The editor did not hand over its text in time.</exception>
    Task<string> GetEditorTextAsync();
    void ShowDocument(DocumentSession session, string? message);
    void ShowSaved(DocumentSession session);
    UnsavedChoice AskUnsaved(string name);
    ConflictChoice AskOverwrite(string name);
    bool AskSaveAsUtf8(string name);
    bool AskReload(string name, bool hasChanges);
    string? PickOpenPath();
    string? PickSavePath(string suggestedName);
    void ShowError(string message);
}

/// <summary>The rules that keep unsaved and externally changed text from being lost.</summary>
public sealed class DocumentWorkflow(DocumentSession session, IDocumentUi ui)
{
    private const string ReadOnlyMessage = "The encoding of the file cannot be detected safely, so it is read-only.";

    private const string NoReplyMessage =
        "The editor is not responding, so nothing was saved and nothing was discarded. Wait a moment and try again.";

    public async Task NewAsync()
    {
        if (!await ConfirmDiscardAsync())
        {
            return;
        }

        session.New();
        ui.ShowDocument(session, null);
    }

    public async Task OpenAsync(string? path = null)
    {
        if (!await ConfirmDiscardAsync())
        {
            return;
        }

        path ??= ui.PickOpenPath();
        if (path is not null)
        {
            Load(path);
        }
    }

    public void Load(string path)
    {
        try
        {
            session.Open(path);
            ui.ShowDocument(session, session.Content.IsReadOnly ? ReadOnlyMessage : null);
        }
        catch (Exception exception) when (IsFileError(exception))
        {
            ui.ShowError($"The file cannot be opened: {Explain(exception)}");
        }
    }

    /// <summary>Returns false when the current text must not be thrown away.</summary>
    public async Task<bool> ConfirmDiscardAsync()
    {
        if (await ReadEditorTextAsync() is not { } text)
        {
            return false;
        }

        if (!session.IsModified(text))
        {
            return true;
        }

        return ui.AskUnsaved(session.Name) switch
        {
            UnsavedChoice.Save => await SaveAsync(),
            UnsavedChoice.Discard => true,
            _ => false,
        };
    }

    public async Task<bool> SaveAsync()
    {
        if (session.Path is null)
        {
            return await SaveAsAsync();
        }

        if (await ReadEditorTextAsync() is not { } text)
        {
            return false;
        }

        try
        {
            var disk = session.CheckDisk();
            if (disk == DiskState.Unchanged && !session.IsModified(text))
            {
                return true;
            }

            if (session.Content.IsReadOnly)
            {
                return false;
            }

            if (disk == DiskState.Changed)
            {
                var choice = ui.AskOverwrite(session.Name);
                if (choice != ConflictChoice.Overwrite)
                {
                    return choice == ConflictChoice.SaveAs && await SaveAsAsync();
                }
            }
        }
        catch (Exception exception) when (IsFileError(exception))
        {
            ui.ShowError($"The file cannot be saved: {Explain(exception)}");
            return false;
        }

        return Write(text, session.Path);
    }

    public async Task<bool> SaveAsAsync()
    {
        if (await ReadEditorTextAsync() is not { } text)
        {
            return false;
        }

        var path = ui.PickSavePath(session.Name);
        return path is not null && Write(text, path);
    }

    public async Task CheckExternalChangeAsync()
    {
        try
        {
            if (!session.TakeExternalChange())
            {
                return;
            }
        }
        catch (Exception exception) when (IsFileError(exception))
        {
            // The other program may still be writing; the next notification or the save checks again.
            return;
        }

        if (await ReadEditorTextAsync() is not { } text)
        {
            return;
        }

        if (ui.AskReload(session.Name, session.IsModified(text)))
        {
            Load(session.Path!);
        }
    }

    /// <summary>Null when the current text is unknown; the caller must then change nothing.</summary>
    private async Task<string?> ReadEditorTextAsync()
    {
        try
        {
            return await ui.GetEditorTextAsync();
        }
        catch (TimeoutException)
        {
            ui.ShowError(NoReplyMessage);
            return null;
        }
    }

    private bool Write(string text, string path, bool asUtf8 = false)
    {
        try
        {
            session.Save(text, path, asUtf8);
            ui.ShowSaved(session);
            return true;
        }
        catch (EncoderFallbackException)
        {
            return ui.AskSaveAsUtf8(session.Name) && Write(text, path, asUtf8: true);
        }
        catch (Exception exception) when (IsFileError(exception))
        {
            ui.ShowError($"The file cannot be saved: {Explain(exception)}");
            return false;
        }
    }

    private static bool IsFileError(Exception exception) =>
        exception is IOException or UnauthorizedAccessException or SecurityException or ArgumentException or NotSupportedException;

    private static string Explain(Exception exception) => exception switch
    {
        FileNotFoundException or DirectoryNotFoundException => "the file or folder was not found.",
        UnauthorizedAccessException => "access is denied, or it is read-only.",
        PathTooLongException => "the path is too long.",
        _ => "the file may be in use or too large, or the drive is not available.",
    };
}
