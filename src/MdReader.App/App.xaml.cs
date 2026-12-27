using System.Windows;

namespace MdReader;

public partial class App : Application
{
    private void OnStartup(object sender, StartupEventArgs e)
    {
        // Ending the process here would throw the unsaved text away.
        DispatcherUnhandledException += (_, failure) =>
        {
            failure.Handled = true;
            MessageBox.Show("An unexpected error occurred. Save your work and restart the application.", "MD Reader");
        };

        var window = new MainWindow(e.Args.FirstOrDefault(argument => argument.Length > 0));
        MainWindow = window;
        SessionEnding += (_, ending) => ending.Cancel = window.HasUnsavedChanges;
        window.Show();
    }
}
