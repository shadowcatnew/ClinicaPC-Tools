using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Text;
using System.Web.Script.Serialization;
using System.Windows.Forms;

internal sealed class BrowserChoice {
    public string Id;
    public string Name;
    public string Executable;
    public override string ToString() { return Name; }
}

internal static class BrowserSupport {
    internal static readonly string[] Ids = { "opera", "opera-gx", "chrome", "edge", "firefox" };
    internal static readonly string[] Names = { "Opera", "Opera GX", "Google Chrome", "Microsoft Edge", "Mozilla Firefox" };
    internal static string DataDirectory {
        get { return Environment.GetEnvironmentVariable("CLINICAPC_DATA_DIR") ??
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "ClinicaPC-Tools", "data"); }
    }
    internal static string[] CandidatePaths(string id, string local, string programFiles, string programFilesX86) {
        var result = new List<string>();
        foreach (string folder in new[] { local, programFiles, programFilesX86 }) {
            if (String.IsNullOrEmpty(folder)) continue;
            if (id == "chrome") result.Add(Path.Combine(folder, @"Google\Chrome\Application\chrome.exe"));
            if (id == "edge") result.Add(Path.Combine(folder, @"Microsoft\Edge\Application\msedge.exe"));
            if (id == "firefox") {
                result.Add(Path.Combine(folder, @"Mozilla Firefox\firefox.exe"));
                result.Add(Path.Combine(folder, @"Programs\Mozilla Firefox\firefox.exe"));
            }
            if (id == "opera" || id == "opera-gx") {
                string product = id == "opera" ? "Opera" : "Opera GX";
                foreach (string relative in new[] { product, Path.Combine("Programs", product) }) {
                    result.Add(Path.Combine(folder, relative, "launcher.exe"));
                    result.Add(Path.Combine(folder, relative, "opera.exe"));
                    result.Add(Path.Combine(folder, relative, @"Application\opera.exe"));
                }
            }
        }
        return result.Distinct(StringComparer.OrdinalIgnoreCase).ToArray();
    }
    internal static BrowserChoice[] Catalog() {
        var list = new List<BrowserChoice>();
        for (int i = 0; i < Ids.Length; i++) {
            string executable = CandidatePaths(Ids[i], Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),
                Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86)).FirstOrDefault(File.Exists);
            list.Add(new BrowserChoice { Id = Ids[i], Name = Names[i], Executable = executable });
        }
        return list.ToArray();
    }
    internal static BrowserChoice Load(string dataDirectory) {
        try {
            var data = new JavaScriptSerializer().Deserialize<Dictionary<string, string>>(File.ReadAllText(Path.Combine(dataDirectory, "browser.json")));
            int index = Array.IndexOf(Ids, data["id"]);
            if (index < 0 || !File.Exists(data["executable"])) return null;
            return new BrowserChoice { Id = Ids[index], Name = Names[index], Executable = data["executable"] };
        } catch { return null; }
    }
    internal static void Save(BrowserChoice browser, string dataDirectory) {
        if (Array.IndexOf(Ids, browser.Id) < 0 || !File.Exists(browser.Executable)) throw new ArgumentException("Navegador no válido");
        Directory.CreateDirectory(dataDirectory);
        string json = new JavaScriptSerializer().Serialize(new Dictionary<string, string> {
            { "id", browser.Id }, { "name", browser.Name }, { "executable", browser.Executable }
        });
        File.WriteAllText(Path.Combine(dataDirectory, "browser.json"), json, new UTF8Encoding(false));
    }
    internal static string ActionUrl(string id, string action) {
        if (Array.IndexOf(Ids, id) < 0) throw new ArgumentException("Navegador no válido");
        switch (action) {
            case "guide": return "http://127.0.0.1:9876/instalar";
            case "extension":
                if (id == "opera" || id == "opera-gx") return "https://addons.opera.com/en/extensions/details/tampermonkey-beta/";
                return "https://www.tampermonkey.net/index.php?browser=" + (id == "edge" ? "edge" : id == "firefox" ? "firefox" : "chrome");
            case "permissions":
                if (id == "opera" || id == "opera-gx") return "opera://extensions/";
                if (id == "edge") return "edge://extensions/";
                if (id == "firefox") return "about:addons";
                return "chrome://extensions/?id=dhdgffkkebhmkfjojejmpbldmpobfkfo";
            case "install": return "https://www.tampermonkey.net/script_installation.php#url=" + Uri.EscapeDataString("http://127.0.0.1:9876/scripts/ClinicaPC-YouTube.user.js");
            case "youtube": return "https://www.youtube.com/";
            default: throw new ArgumentException("Acción no permitida");
        }
    }
    internal static bool Choose() {
        Application.EnableVisualStyles();
        var catalog = Catalog();
        BrowserChoice saved = Load(DataDirectory);
        using (var form = new Form()) {
            form.Text = "¿En qué navegador quieres configurar YouTube?";
            form.ClientSize = new Size(540, 300);
            form.StartPosition = FormStartPosition.CenterScreen;
            form.FormBorderStyle = FormBorderStyle.FixedDialog;
            form.MaximizeBox = false; form.MinimizeBox = false;
            form.Font = new Font("Segoe UI", 10);
            form.Controls.Add(new Label { Text = "Elige el navegador donde usarás AUDIO, VIDEO y SUBTÍTULOS.", Left = 22, Top = 22, Width = 495, Height = 45 });
            var combo = new ComboBox { Left = 22, Top = 76, Width = 330, DropDownStyle = ComboBoxStyle.DropDownList };
            combo.Items.Add("Selecciona tu navegador…");
            foreach (var browser in catalog) combo.Items.Add(browser);
            combo.SelectedIndex = saved == null ? 0 : Array.FindIndex(catalog, item => item.Id == saved.Id) + 1;
            var pathLabel = new Label { Left = 22, Top = 121, Width = 495, Height = 68 };
            var browse = new Button { Text = "Examinar…", Left = 365, Top = 74, Width = 150, Height = 33 };
            var ok = new Button { Text = "Continuar", Left = 285, Top = 248, Width = 110, Height = 34 };
            var cancel = new Button { Text = "Cancelar", Left = 405, Top = 248, Width = 110, Height = 34, DialogResult = DialogResult.Cancel };
            Action update = () => {
                var choice = combo.SelectedItem as BrowserChoice;
                browse.Enabled = choice != null; ok.Enabled = choice != null;
                pathLabel.Text = choice == null ? "Todos los pasos se abrirán en el navegador que elijas." :
                    String.IsNullOrEmpty(choice.Executable) ? "No se detectó " + choice.Name + ". Pulsa Examinar para seleccionar su ejecutable." : "Se usará: " + choice.Executable;
            };
            Func<bool> selectFile = () => {
                var choice = combo.SelectedItem as BrowserChoice;
                if (choice == null) return false;
                using (var file = new OpenFileDialog()) {
                    file.Title = "Selecciona el ejecutable de " + choice.Name;
                    file.Filter = "Navegador (*.exe)|*.exe";
                    if (file.ShowDialog(form) != DialogResult.OK) return false;
                    choice.Executable = file.FileName; update(); return true;
                }
            };
            if (saved != null) catalog.First(item => item.Id == saved.Id).Executable = saved.Executable;
            combo.SelectedIndexChanged += (sender, args) => update();
            browse.Click += (sender, args) => selectFile();
            ok.Click += (sender, args) => {
                var choice = combo.SelectedItem as BrowserChoice;
                if (choice == null) return;
                if (!File.Exists(choice.Executable) && !selectFile()) return;
                try { Save(choice, DataDirectory); form.DialogResult = DialogResult.OK; form.Close(); }
                catch (Exception error) { MessageBox.Show(form, error.Message, "No se pudo guardar el navegador"); }
            };
            form.Controls.AddRange(new Control[] { combo, browse, pathLabel, ok, cancel });
            form.Controls.Add(new Label { Text = "Tu elección se recordará. Puedes cambiarla después en la guía.", Left = 22, Top = 204, Width = 495, Height = 34 });
            form.AcceptButton = ok; form.CancelButton = cancel;
            update();
            return form.ShowDialog() == DialogResult.OK;
        }
    }
    internal static bool Open(string action, bool forceChoice) {
        if (forceChoice || Load(DataDirectory) == null) { if (!Choose()) return false; }
        var browser = Load(DataDirectory);
        if (browser == null) throw new InvalidOperationException("Vuelve a elegir el navegador en la guía de instalación.");
        string url = ActionUrl(browser.Id, action);
        Process.Start(new ProcessStartInfo(browser.Executable, "\"" + url + "\"") { UseShellExecute = true });
        return true;
    }
}
