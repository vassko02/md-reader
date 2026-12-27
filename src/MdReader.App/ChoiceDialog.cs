using System.Windows;
using System.Windows.Controls;

namespace MdReader;

/// <summary>A message box with labelled buttons, which the system message box cannot offer.</summary>
internal static class ChoiceDialog
{
    public static int Show(Window owner, string message, string[] labels, int cancelIndex)
    {
        var picked = cancelIndex;
        var buttons = new StackPanel { Orientation = Orientation.Horizontal, HorizontalAlignment = HorizontalAlignment.Right };
        var content = new StackPanel { Margin = new Thickness(20) };
        content.Children.Add(new TextBlock { Text = message, TextWrapping = TextWrapping.Wrap, Margin = new Thickness(0, 0, 0, 18) });
        content.Children.Add(buttons);

        var dialog = new Window
        {
            Owner = owner,
            Title = "MD Reader",
            Content = content,
            Width = 440,
            SizeToContent = SizeToContent.Height,
            ResizeMode = ResizeMode.NoResize,
            ShowInTaskbar = false,
            WindowStartupLocation = WindowStartupLocation.CenterOwner,
        };

        for (var i = 0; i < labels.Length; i++)
        {
            var index = i;
            var button = new Button
            {
                Content = labels[i],
                MinWidth = 90,
                Padding = new Thickness(12, 5, 12, 5),
                Margin = new Thickness(8, 0, 0, 0),
                IsDefault = i == 0,
                IsCancel = i == cancelIndex,
            };
            button.Click += (_, _) =>
            {
                picked = index;
                dialog.DialogResult = true;
            };
            buttons.Children.Add(button);
        }

        dialog.Loaded += (_, _) => buttons.Children[0].Focus();
        dialog.ShowDialog();
        return picked;
    }
}
