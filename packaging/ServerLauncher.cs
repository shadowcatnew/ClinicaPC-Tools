using System;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Reflection;
using System.Threading;
using System.Windows.Forms;

[assembly: AssemblyTitle("Servidor de descarga YT")]
[assembly: AssemblyDescription("Servidor de descarga YT")]
[assembly: AssemblyProduct("ClinicaPC-Tools")]
[assembly: AssemblyVersion("9.0.0.0")]

internal static class ServerLauncher {
    [STAThread]
    private static int Main(string[] args) {
        if (args.Length == 2 && args[0] == "--browser-action") {
            try {
                if (args[1] == "choose") BrowserSupport.Open("guide", true);
                else { BrowserSupport.ActionUrl("opera", args[1]); BrowserSupport.Open(args[1], false); }
                return 0;
            } catch (Exception error) { MessageBox.Show(error.Message, "Configuración del navegador"); return 1; }
        }
        string root = AppDomain.CurrentDomain.BaseDirectory;
        string data = Environment.GetEnvironmentVariable("CLINICAPC_DATA_DIR") ??
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "ClinicaPC-Tools", "data");
        Directory.CreateDirectory(data);
        bool created;
        string key = System.Security.Principal.WindowsIdentity.GetCurrent().User.Value + "-" +
            (Environment.GetEnvironmentVariable("CLINICAPC_PORT") ?? "9876");
        using (var mutex = new Mutex(true, @"Local\ClinicaPC-ServidorYT-" + key, out created)) {
            bool open = Array.IndexOf(args, "--instalar-botones") >= 0;
            bool chooseBrowser = Array.IndexOf(args, "--elegir-navegador") >= 0;
            if (!created) {
                if (open) OpenPortal(chooseBrowser);
                return 0;
            }
            try {
                // El lanzador permanece activo con el nombre solicitado en el Administrador de tareas.
                var start = new ProcessStartInfo(Path.Combine(root, "node", "node.exe"), "\"" + Path.Combine(root, "server.js") + "\"");
                start.WorkingDirectory = root;
                start.UseShellExecute = false;
                start.CreateNoWindow = true;
                start.WindowStyle = ProcessWindowStyle.Hidden;
                start.RedirectStandardOutput = true;
                start.RedirectStandardError = true;
                using (var log = new StreamWriter(Path.Combine(data, "servidor.log"), true, System.Text.Encoding.UTF8)) {
                    log.AutoFlush = true;
                    using (var child = new Process()) {
                        child.StartInfo = start;
                        DataReceivedEventHandler write = (sender, evt) => {
                            if (evt.Data != null) lock (log) log.WriteLine(DateTime.Now.ToString("s") + " " + evt.Data);
                        };
                        child.OutputDataReceived += write;
                        child.ErrorDataReceived += write;
                        child.Start();
                        child.BeginOutputReadLine(); child.BeginErrorReadLine();
                        if (open) {
                            for (int i = 0; i < 50; i++) {
                                try {
                                    using (var client = new WebClient()) {
                                        if (client.DownloadString("http://127.0.0.1:9876/ping").Contains("ClinicaPC-Tools")) break;
                                    }
                                } catch { }
                                Thread.Sleep(100);
                            }
                            OpenPortal(chooseBrowser);
                        }
                        child.WaitForExit();
                        if (child.ExitCode == 75 && File.Exists(Path.Combine(data, "updates", "pending.json"))) {
                            string helper = Path.Combine(data, "updates", "Apply-Updates.ps1");
                            File.Copy(Path.Combine(root, "Apply-Updates.ps1"), helper, true);
                            var update = new ProcessStartInfo(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.System), @"WindowsPowerShell\v1.0\powershell.exe"),
                                "-NoProfile -ExecutionPolicy Bypass -File \"" + helper + "\" -Root \"" + root.TrimEnd('\\') + "\" -DataDirectory \"" + data + "\" -WaitProcessId " + Process.GetCurrentProcess().Id);
                            update.UseShellExecute = false; update.CreateNoWindow = true; update.WindowStyle = ProcessWindowStyle.Hidden;
                            Process.Start(update);
                            return 0;
                        }
                        return child.ExitCode;
                    }
                }
            } catch (Exception e) {
                File.AppendAllText(Path.Combine(data, "lanzador.log"), DateTime.Now.ToString("s") + " " + e + Environment.NewLine);
                if (open) MessageBox.Show(e.Message, "Servidor de descarga YT", MessageBoxButtons.OK, MessageBoxIcon.Error);
                return 1;
            } finally { mutex.ReleaseMutex(); }
        }
    }
    private static void OpenPortal(bool chooseBrowser) {
        BrowserSupport.Open("guide", chooseBrowser);
    }
}
