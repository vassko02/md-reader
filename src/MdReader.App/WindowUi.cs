using System.Windows;
using Microsoft.Win32;

namespace MdReader;

internal sealed class WindowUi(Window owner, EditorBridge editor, Action documentChanged) : IDocumentUi
{
    private const string Filter = "Markdown files|*.md;*.markdown;*.mdown;*.mkd|Text files|*.txt|All files|*.*";

    public Task<string> GetEditorTextAsync() => editor.RequestTextAsync();

    public void ShowDocument(DocumentSession session, string? message)
    {
        editor.Show(session, session.EditorText, message);
        documentChanged();
    }

    public void ShowSaved(DocumentSession session)
    {
        editor.Saved(session);
        documentChanged();
    }

    public UnsavedChoice AskUnsaved(string name) => Ask(
        $"“{name}” has unsaved changes.",
        cancelIndex: 2,
        ("Save", UnsavedChoice.Save),
        ("Discard", UnsavedChoice.Discard),
        ("Cancel", UnsavedChoice.Cancel));

    public ConflictChoice AskOverwrite(string name) => Ask(
        $"“{name}” was changed by another program in the meantime. What should happen to your version?",
        cancelIndex: 2,
        ("Save As", ConflictChoice.SaveAs),
        ("Overwrite", ConflictChoice.Overwrite),
        ("Cancel", ConflictChoice.Cancel));

    public bool AskSaveAsUtf8(string name) => Ask(
        $"The original encoding of “{name}” cannot store the new characters. Save it as UTF-8?",
        cancelIndex: 1,
        ("Save as UTF-8", true),
        ("Cancel", false));

    public bool AskReload(string name, bool hasChanges) => Ask(
        hasChanges
            ? $"“{name}” was changed by another program. Reloading discards your unsaved changes."
            : $"“{name}” was changed by another program.",
        cancelIndex: 0,
        (hasChanges ? "Keep mine" : "Not now", false),
        ("Reload", true));

    public string? PickOpenPath()
    {
        var dialog = new OpenFileDialog { Filter = Filter, Title = "Open" };
        return dialog.ShowDialog(owner) == true ? dialog.FileName : null;
    }

    public string? PickSavePath(string suggestedName)
    {
        var dialog = new SaveFileDialog { Filter = Filter, Title = "Save As", FileName = suggestedName, DefaultExt = ".md" };
        return dialog.ShowDialog(owner) == true ? dialog.FileName : null;
    }

    public void ShowError(string message) =>
        MessageBox.Show(owner, message, "MD Reader", MessageBoxButton.OK, MessageBoxImage.Warning);

    /// <summary>The first option is the default, so it must never destroy anything.</summary>
    private T Ask<T>(string message, int cancelIndex, params (string Label, T Value)[] options)
    {
        var picked = ChoiceDialog.Show(owner, message, [.. options.Select(option => option.Label)], cancelIndex);
        return options[picked].Value;
    }
}
