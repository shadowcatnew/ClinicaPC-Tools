using System;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Text;
using System.Windows.Forms;

[assembly: AssemblyTitle("Instalador ClinicaPC-Tools")]
[assembly: AssemblyDescription("Instalador del Servidor de descarga YT y botones de Tampermonkey")]
[assembly: AssemblyVersion("9.0.0.0")]

internal static class Setup {
    [STAThread]
    private static int Main(string[] args) {
        string temporary = Path.Combine(Path.GetTempPath(), "ClinicaPC-Setup-" + Guid.NewGuid().ToString("N"));
        bool extractOnly = args.Length == 2 && args[0] == "--extract-only";
        string target = extractOnly ? Path.GetFullPath(args[1]) : temporary;
        Form progress = null;
        try {
            if (!extractOnly) {
                Application.EnableVisualStyles();
                progress = new Form { Text = "Instalar ClinicaPC-Tools", Width = 480, Height = 145,
                    StartPosition = FormStartPosition.CenterScreen, FormBorderStyle = FormBorderStyle.FixedDialog,
                    MaximizeBox = false, MinimizeBox = false, ControlBox = false };
                progress.Controls.Add(new Label { Text = "Preparando el servidor y los tres botones de YouTube…\nEsto puede tardar unos minutos.", Dock = DockStyle.Fill, Padding = new Padding(20) });
                progress.Show(); Application.DoEvents();
            }
            Directory.CreateDirectory(target);
            using (var input = File.OpenRead(Assembly.GetExecutingAssembly().Location)) {
                input.Seek(-24, SeekOrigin.End);
                using (var reader = new BinaryReader(input, Encoding.UTF8, true)) {
                    long offset = reader.ReadInt64();
                    string marker = Encoding.ASCII.GetString(reader.ReadBytes(16));
                    if (marker != "CLINICAPC_ZIP_V1" || offset < 0 || offset >= input.Length - 24) throw new InvalidDataException("Instalador incompleto.");
                    input.Position = offset;
                    // ZipArchive necesita un flujo que empiece en cero, sin la cabecera EXE.
                    string zipFile = Path.Combine(temporary, "payload.zip");
                    Directory.CreateDirectory(temporary);
                    using (var zipOutput = File.Create(zipFile)) {
                        var buffer = new byte[1024 * 1024];
                        long remaining = input.Length - 24 - offset;
                        while (remaining > 0) {
                            int count = input.Read(buffer, 0, (int)Math.Min(buffer.Length, remaining));
                            if (count == 0) throw new EndOfStreamException();
                            zipOutput.Write(buffer, 0, count); remaining -= count;
                        }
                    }
                    using (var zip = ZipFile.OpenRead(zipFile)) {
                        string prefix = Path.GetFullPath(target).TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar;
                        foreach (var entry in zip.Entries) {
                            string destination = Path.GetFullPath(Path.Combine(target, entry.FullName));
                            if (!destination.StartsWith(prefix, StringComparison.OrdinalIgnoreCase)) throw new InvalidDataException("Ruta de paquete inválida.");
                            Directory.CreateDirectory(Path.GetDirectoryName(destination));
                            if (entry.Name.Length > 0) entry.ExtractToFile(destination, true);
                            if (progress != null) Application.DoEvents();
                        }
                    }
                }
            }
            if (progress != null) { progress.Close(); progress.Dispose(); progress = null; }
            if (extractOnly) return 0;
            string powershell = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.System), @"WindowsPowerShell\v1.0\powershell.exe");
            var start = new ProcessStartInfo(powershell, "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File \"" + Path.Combine(target, "Instalar.ps1") + "\"");
            start.UseShellExecute = false; start.CreateNoWindow = true;
            using (var installer = Process.Start(start)) { installer.WaitForExit(); return installer.ExitCode; }
        } catch (Exception e) {
            MessageBox.Show(e.Message, "Instalador ClinicaPC-Tools", MessageBoxButtons.OK, MessageBoxIcon.Error);
            return 1;
        } finally {
            if (progress != null) progress.Dispose();
            if (Directory.Exists(temporary)) {
                try { Directory.Delete(temporary, true); } catch { }
            }
        }
    }
}
