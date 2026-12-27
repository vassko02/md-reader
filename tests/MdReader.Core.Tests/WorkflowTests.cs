namespace MdReader.Tests;

public sealed class WorkflowTests : IDisposable
{
    private readonly TempFolder _folder = new();
    private readonly DocumentSession _session = new();
    private readonly FakeUi _ui = new();
    private readonly DocumentWorkflow _workflow;

    public WorkflowTests() => _workflow = new DocumentWorkflow(_session, _ui);

    public void Dispose() => _folder.Dispose();

    private string Open(string text)
    {
        var path = _folder.Write("doc.md", System.Text.Encoding.UTF8.GetBytes(text));
        _workflow.Load(path);
        _ui.Text = _session.EditorText;
        return path;
    }

    private string[] TemporaryFiles() => Directory.GetFiles(_folder.Root, "*.tmp");

    [Fact]
    public async Task SaveWithoutChangeDoesNotTouchTheFile()
    {
        var path = Open("a\r\n");
        var stamp = new DateTime(2001, 1, 1, 0, 0, 0, DateTimeKind.Utc);
        File.SetLastWriteTimeUtc(path, stamp);

        Assert.True(await _workflow.SaveAsync());
        Assert.Equal(stamp, File.GetLastWriteTimeUtc(path));
    }

    [Fact]
    public async Task FailedSaveKeepsTheOriginalAndReportsIt()
    {
        var path = Open("original");
        _ui.Text = "changed";
        using (new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.Read))
        {
            Assert.False(await _workflow.SaveAsync());
        }

        Assert.Equal("original", File.ReadAllText(path));
        Assert.Single(_ui.Errors);
        Assert.Empty(TemporaryFiles());
    }

    [Fact]
    public async Task ReadOnlyFileIsNotOverwritten()
    {
        var path = Open("original");
        File.SetAttributes(path, FileAttributes.ReadOnly);
        _ui.Text = "changed";

        Assert.False(await _workflow.SaveAsync());
        Assert.Equal("original", File.ReadAllText(path));
        Assert.Single(_ui.Errors);
    }

    [Theory]
    [InlineData(ConflictChoice.Cancel, "theirs", false)]
    [InlineData(ConflictChoice.Overwrite, "mine", true)]
    public async Task ExternalChangeIsNotOverwrittenWithoutConsent(ConflictChoice choice, string expected, bool saved)
    {
        var path = Open("original");
        _ui.Text = "mine";
        File.WriteAllText(path, "theirs");
        _ui.Conflict = choice;

        Assert.Equal(saved, await _workflow.SaveAsync());
        Assert.Equal(expected, File.ReadAllText(path));
    }

    [Fact]
    public async Task CancellingTheUnsavedPromptKeepsTheDocument()
    {
        var path = Open("original");
        _ui.Text = "changed";
        _ui.Unsaved = UnsavedChoice.Cancel;

        await _workflow.NewAsync();
        await _workflow.OpenAsync(_folder.Write("other.md"));

        Assert.Equal(path, _session.Path);
        Assert.False(await _workflow.ConfirmDiscardAsync());
    }

    [Fact]
    public async Task ChoosingSaveWritesBeforeOpeningAnotherFile()
    {
        var path = Open("original");
        _ui.Text = "changed";
        _ui.Unsaved = UnsavedChoice.Save;
        var other = _folder.Write("other.md");

        await _workflow.OpenAsync(other);

        Assert.Equal("changed", File.ReadAllText(path));
        Assert.Equal(other, _session.Path);
    }

    [Fact]
    public async Task ExternalChangeOffersReload()
    {
        var path = Open("original");
        File.WriteAllText(path, "theirs");
        _ui.Reload = true;

        await _workflow.CheckExternalChangeAsync();

        Assert.Equal("theirs", _session.EditorText);
    }

    [Fact]
    public async Task DeclinedReloadIsNotAskedAgainUntilTheFileChangesAgain()
    {
        var path = Open("original");
        File.WriteAllText(path, "theirs");

        await _workflow.CheckExternalChangeAsync();
        await _workflow.CheckExternalChangeAsync();
        Assert.Equal(1, _ui.ReloadQuestions);

        File.WriteAllText(path, "theirs again");
        await _workflow.CheckExternalChangeAsync();
        Assert.Equal(2, _ui.ReloadQuestions);
    }

    [Fact]
    public async Task UnrepresentableTextIsSavedAsUtf8OnlyWithConsent()
    {
        var path = _folder.Write("legacy.md", 0xF5);
        _workflow.Load(path);
        _ui.Text = "漢";

        Assert.False(await _workflow.SaveAsync());
        Assert.Equal<byte>([0xF5], File.ReadAllBytes(path));

        _ui.SaveAsUtf8 = true;
        Assert.True(await _workflow.SaveAsync());
        Assert.Equal("漢", File.ReadAllText(path));
    }

    [Fact]
    public void RecoveryCopyKeepsUnsavedTextAndLeavesTheOriginalAlone()
    {
        var path = Open("one\r\n");

        var copy = RecoveryCopy.Save(_session, "one\ntwo\n", _folder.Root);

        Assert.Equal("one\r\ntwo\r\n", File.ReadAllText(copy));
        Assert.Equal("one\r\n", File.ReadAllText(path));
    }

    [Fact]
    public async Task UnresponsiveEditorStopsSavingClosingAndDiscarding()
    {
        var path = Open("original");
        _ui.Text = "changed";
        _ui.Unsaved = UnsavedChoice.Discard;
        _ui.Unresponsive = true;

        Assert.False(await _workflow.SaveAsync());
        Assert.False(await _workflow.SaveAsAsync());
        Assert.False(await _workflow.ConfirmDiscardAsync());
        await _workflow.OpenAsync(_folder.Write("other.md"));

        Assert.Equal(path, _session.Path);
        Assert.Equal("original", File.ReadAllText(path));
        Assert.Equal(4, _ui.Errors.Count);
    }

    [Fact]
    public async Task UnresponsiveEditorIsNotReloadedOver()
    {
        var path = Open("original");
        File.WriteAllText(path, "theirs");
        _ui.Reload = true;
        _ui.Unresponsive = true;

        await _workflow.CheckExternalChangeAsync();

        Assert.Equal("original", _session.EditorText);
        Assert.Equal(0, _ui.ReloadQuestions);
        Assert.Single(_ui.Errors);
    }

    [Fact]
    public async Task DeletedFileIsRecreatedOnSave()
    {
        var path = Open("original");
        File.Delete(path);

        Assert.True(await _workflow.SaveAsync());
        Assert.Equal("original", File.ReadAllText(path));
    }

    [Fact]
    public void OpeningAMissingFileReportsAnErrorWithoutInternalDetails()
    {
        _workflow.Load(Path.Combine(_folder.Root, "missing.md"));

        var error = Assert.Single(_ui.Errors);
        Assert.DoesNotContain("Exception", error);
    }

    private sealed class FakeUi : IDocumentUi
    {
        public string Text { get; set; } = "";
        public UnsavedChoice Unsaved { get; set; } = UnsavedChoice.Discard;
        public ConflictChoice Conflict { get; set; } = ConflictChoice.Cancel;
        public bool Reload { get; set; }
        public bool SaveAsUtf8 { get; set; }
        public List<string> Errors { get; } = [];

        public bool Unresponsive { get; set; }

        public Task<string> GetEditorTextAsync() =>
            Unresponsive ? Task.FromException<string>(new TimeoutException()) : Task.FromResult(Text);
        public void ShowDocument(DocumentSession session, string? message) => Text = session.EditorText;
        public void ShowSaved(DocumentSession session) { }
        public UnsavedChoice AskUnsaved(string name) => Unsaved;
        public ConflictChoice AskOverwrite(string name) => Conflict;
        public bool AskSaveAsUtf8(string name) => SaveAsUtf8;
        public int ReloadQuestions { get; private set; }

        public bool AskReload(string name, bool hasChanges)
        {
            ReloadQuestions++;
            return Reload;
        }
        public string? PickOpenPath() => null;
        public string? PickSavePath(string suggestedName) => null;
        public void ShowError(string message) => Errors.Add(message);
    }
}
