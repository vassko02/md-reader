namespace MdReader.Tests;

public sealed class SecurityTests : IDisposable
{
    private readonly TempFolder _folder = new();

    public void Dispose() => _folder.Dispose();

    [Fact]
    public void ImagesBelowTheDocumentFolderResolve()
    {
        var document = _folder.Write("docs/a.md");
        var image = _folder.Write("docs/img/café x.png");

        var resolved = ImagePathResolver.Resolve(document, "img/café x.png");

        Assert.Equal((image, "image/png"), resolved);
    }

    [Theory]
    [InlineData("../secret.png")]
    [InlineData("img/../../secret.png")]
    [InlineData("notes.txt")]
    [InlineData(@"C:\Windows\win.png")]
    [InlineData(@"\\server\share\a.png")]
    [InlineData("/secret.png")]
    [InlineData("a.png:stream")]
    [InlineData("missing.png")]
    public void OtherFilesAreNotReadable(string relative)
    {
        var document = _folder.Write("docs/a.md");
        _folder.Write("secret.png");
        _folder.Write("docs/notes.txt");

        Assert.Null(ImagePathResolver.Resolve(document, relative));
    }

    [Theory]
    [InlineData("a\0.png")]
    [InlineData("a\n.png")]
    [InlineData("img\t/a.png")]
    public void ControlCharactersAreRefused(string relative) =>
        Assert.Null(ImagePathResolver.Resolve(_folder.Write("docs/a.md"), relative));

    [Theory]
    [InlineData("docs/target")]
    [InlineData("outside")]
    public void NothingBehindALinkIsRead(string target)
    {
        var document = _folder.Write("docs/a.md");
        _folder.Write($"{target}/a.png");
        var link = Path.Combine(_folder.Root, "docs", "link");
        CreateJunction(link, Path.GetFullPath(Path.Combine(_folder.Root, target)));
        try
        {
            Assert.True(File.Exists(Path.Combine(link, "a.png")));
            Assert.Null(ImagePathResolver.Resolve(document, "link/a.png"));
        }
        finally
        {
            // Removes the link only, never what it points to.
            Directory.Delete(link);
        }
    }

    [Theory]
    [InlineData(@"C:\", @"C:\a.png", true)]
    [InlineData(@"C:\docs", @"C:\docs\a.png", true)]
    [InlineData(@"C:\docs", @"C:\docs2\a.png", false)]
    [InlineData(@"C:\", @"D:\a.png", false)]
    public void DocumentsInADriveRootHaveImages(string root, string path, bool inside) =>
        Assert.Equal(inside, ImagePathResolver.IsInside(root, path));

    [Theory]
    [InlineData(ImagePathResolver.MaxImageSize, true)]
    [InlineData(ImagePathResolver.MaxImageSize + 1, false)]
    public void OversizedImagesAreRefused(long size, bool allowed)
    {
        var document = _folder.Write("a.md");
        var image = _folder.Write("big.png");
        using (var stream = File.OpenWrite(image))
        {
            stream.SetLength(size);
        }

        Assert.Equal(allowed, ImagePathResolver.Resolve(document, "big.png") is not null);
    }

    [Theory]
    [InlineData("""{"type":"changed","docId":1,"text":"\ud800"}""")]
    [InlineData("""{"type":"openExternal","url":"\udc00"}""")]
    [InlineData("""{"type":"\ud800"}""")]
    public void UnpairedSurrogatesAreIgnored(string json) => Assert.Null(WebMessage.Parse(json));

    // Built at run time: attribute arguments cannot carry a lone surrogate.
    [Fact]
    public void LiteralUnpairedSurrogatesAreIgnored() =>
        Assert.Null(WebMessage.Parse($$"""{"type":"changed","docId":1,"text":"{{(char)0xD800}}"}"""));

    [Fact]
    public void ACrashingRendererIsReloadedThreeTimesOnly()
    {
        var budget = new ReloadBudget();

        Assert.Equal([true, true, true, false, false], Enumerable.Range(0, 5).Select(_ => budget.TryTake()));
    }

    private static void CreateJunction(string link, string target)
    {
        // Unlike symbolic links, junctions need no special rights.
        var start = new System.Diagnostics.ProcessStartInfo("cmd.exe", ["/c", "mklink", "/J", link, target])
        {
            CreateNoWindow = true,
            RedirectStandardOutput = true,
        };
        using var process = System.Diagnostics.Process.Start(start)!;
        process.WaitForExit();
        Assert.Equal(0, process.ExitCode);
    }

    [Fact]
    public void UnsavedDocumentsHaveNoImageFolder() => Assert.Null(ImagePathResolver.Resolve(null, "a.png"));

    [Theory]
    [InlineData("https://example.com/a?b=c", true)]
    [InlineData("mailto:someone@example.com", true)]
    [InlineData("file:///C:/Windows/notepad.exe", false)]
    [InlineData("javascript:alert(1)", false)]
    [InlineData(@"C:\Windows\notepad.exe", false)]
    [InlineData("ms-settings:defaultapps", false)]
    [InlineData("https://example.com/\n", false)]
    public void OnlyWebAndMailLinksLeaveTheApp(string url, bool allowed) =>
        Assert.Equal(allowed, LinkPolicy.AllowedExternal(url) is not null);

    [Theory]
    [InlineData("not json")]
    [InlineData("[]")]
    [InlineData("""{"type":"readFile","path":"C:/secret"}""")]
    [InlineData("""{"type":"command","name":"delete"}""")]
    [InlineData("""{"type":"changed","docId":"1","text":"a"}""")]
    [InlineData("""{"type":"openExternal","url":5}""")]
    public void UnknownOrMalformedMessagesAreIgnored(string json) => Assert.Null(WebMessage.Parse(json));

    [Fact]
    public void ValidMessagesAreRead()
    {
        Assert.Equal(new WebMessage.Command(EditorCommand.SaveAs), WebMessage.Parse("""{"type":"command","name":"saveAs"}"""));
        Assert.Equal(new WebMessage.Changed(2, "a"), WebMessage.Parse("""{"type":"changed","docId":2,"text":"a","path":"ignored"}"""));
    }
}
