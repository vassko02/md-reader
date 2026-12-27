using System.Text;

namespace MdReader;

/// <summary>
/// The editor works with LF only. These helpers give every line that survived editing its original
/// ending back, so that files with CRLF, LF or mixed endings are not rewritten.
/// </summary>
public static class LineEndings
{
    private const long MaxDiffCells = 4_000_000;

    private readonly record struct Line(string Text, string Ending);

    public static string Normalize(string text) => text.Replace("\r\n", "\n").Replace('\r', '\n');

    public static string Restore(string original, string edited)
    {
        if (edited == Normalize(original))
        {
            return original;
        }

        var before = Split(original);
        var after = edited.Split('\n');
        var dominant = Dominant(before);
        var endings = MatchEndings(before, after);

        var result = new StringBuilder(edited.Length + after.Length);
        for (var i = 0; i < after.Length; i++)
        {
            result.Append(after[i]);
            if (i < after.Length - 1)
            {
                result.Append(endings[i] is { Length: > 0 } ending ? ending : dominant);
            }
        }

        return result.ToString();
    }

    public static string Describe(string text)
    {
        var endings = Split(text).Select(line => line.Ending).Where(ending => ending.Length > 0).Distinct().ToList();
        return endings.Count switch
        {
            0 => "CRLF",
            1 => endings[0] == "\r\n" ? "CRLF" : endings[0] == "\n" ? "LF" : "CR",
            _ => "mixed line endings",
        };
    }

    private static List<Line> Split(string text)
    {
        var lines = new List<Line>();
        var start = 0;
        for (var i = 0; i < text.Length; i++)
        {
            if (text[i] is not ('\r' or '\n'))
            {
                continue;
            }

            var length = text[i] == '\r' && i + 1 < text.Length && text[i + 1] == '\n' ? 2 : 1;
            lines.Add(new Line(text[start..i], text.Substring(i, length)));
            i += length - 1;
            start = i + 1;
        }

        lines.Add(new Line(text[start..], ""));
        return lines;
    }

    private static string Dominant(List<Line> lines) =>
        lines.Where(line => line.Ending.Length > 0)
            .GroupBy(line => line.Ending)
            .OrderByDescending(group => group.Count())
            .FirstOrDefault()?.Key ?? "\r\n";

    /// <summary>For each edited line, the ending of the original line it corresponds to, if any.</summary>
    private static string?[] MatchEndings(List<Line> before, string[] after)
    {
        var endings = new string?[after.Length];
        var limit = Math.Min(before.Count, after.Length);
        var head = 0;
        while (head < limit && before[head].Text == after[head])
        {
            endings[head] = before[head].Ending;
            head++;
        }

        var tail = 0;
        while (tail < limit - head && before[^(tail + 1)].Text == after[^(tail + 1)])
        {
            endings[^(tail + 1)] = before[^(tail + 1)].Ending;
            tail++;
        }

        MatchMiddle(before, after, endings, head, tail);
        if (before.Count == after.Length)
        {
            // Lines edited in place have no textual match but still have a position.
            for (var i = 0; i < after.Length; i++)
            {
                endings[i] ??= before[i].Ending;
            }
        }

        return endings;
    }

    /// <summary>Longest common subsequence of the lines between the unchanged head and tail.</summary>
    private static void MatchMiddle(List<Line> before, string[] after, string?[] endings, int head, int tail)
    {
        var rows = before.Count - head - tail;
        var columns = after.Length - head - tail;
        if (rows <= 0 || columns <= 0 || (long)rows * columns > MaxDiffCells)
        {
            return;
        }

        var lengths = new int[rows + 1, columns + 1];
        for (var r = rows - 1; r >= 0; r--)
        {
            for (var c = columns - 1; c >= 0; c--)
            {
                lengths[r, c] = before[head + r].Text == after[head + c]
                    ? lengths[r + 1, c + 1] + 1
                    : Math.Max(lengths[r + 1, c], lengths[r, c + 1]);
            }
        }

        for (int r = 0, c = 0; r < rows && c < columns;)
        {
            if (before[head + r].Text == after[head + c])
            {
                endings[head + c++] = before[head + r++].Ending;
            }
            else if (lengths[r + 1, c] >= lengths[r, c + 1])
            {
                r++;
            }
            else
            {
                c++;
            }
        }
    }
}
