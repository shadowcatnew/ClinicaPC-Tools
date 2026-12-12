using System;
using System.IO;
using System.Linq;
using System.Threading;

internal static class BrowserSupportTests {
    private static void Check(bool value, string message) { if (!value) throw new Exception(message); }
    [STAThread]
    private static int Main(string[] args) {
        try {
            string work = args[0];
            string recorder = Path.Combine(work, "navegador de prueba.exe");
            string capture = Path.Combine(work, "url.txt");
            Environment.SetEnvironmentVariable("CLINICAPC_DATA_DIR", work);
            Environment.SetEnvironmentVariable("CLINICAPC_BROWSER_TEST_CAPTURE", capture);
            string[] actions = { "guide", "extension", "permissions", "install", "youtube" };
            string[] permissions = { "opera://extensions/", "opera://extensions/", "chrome://extensions/?id=dhdgffkkebhmkfjojejmpbldmpobfkfo", "edge://extensions/", "about:addons" };
            for (int i = 0; i < BrowserSupport.Ids.Length; i++) {
                string id = BrowserSupport.Ids[i];
                BrowserSupport.Save(new BrowserChoice { Id = id, Name = BrowserSupport.Names[i], Executable = recorder }, work);
                Check(BrowserSupport.Load(work).Id == id, "No conserva " + id);
                Check(BrowserSupport.Load(work).Executable == recorder, "Cambia el ejecutable elegido");
                Check(BrowserSupport.ActionUrl(id, "permissions") == permissions[i], "Ajustes incorrectos para " + id);
                if (id.StartsWith("opera")) Check(BrowserSupport.ActionUrl(id, "extension").StartsWith("https://addons.opera.com/"), "Tienda incorrecta de Opera");
                foreach (string action in actions) {
                    if (File.Exists(capture)) File.Delete(capture);
                    Check(BrowserSupport.Open(action, false), "No abre " + action);
                    string actual = null;
                    for (int attempt = 0; attempt < 100; attempt++) {
                        try { if (File.Exists(capture)) actual = File.ReadAllText(capture); } catch (IOException) {}
                        if (!String.IsNullOrEmpty(actual)) break;
                        Thread.Sleep(50);
                    }
                    Check(actual == BrowserSupport.ActionUrl(id, action), "Ruta incorrecta para " + id + ": " + action);
                }
            }
            Check(BrowserSupport.CandidatePaths("opera", work, work, work).Contains(Path.Combine(work, @"Programs\Opera\launcher.exe")), "No detecta Opera por usuario");
            Check(BrowserSupport.CandidatePaths("opera-gx", work, work, work).Contains(Path.Combine(work, @"Programs\Opera GX\launcher.exe")), "No detecta Opera GX por usuario");
            BrowserSupport.Save(new BrowserChoice { Id = "opera", Name = "Opera", Executable = recorder }, work);
            File.Delete(recorder);
            Check(BrowserSupport.Load(work) == null, "No debe cambiar a Chrome si falta Opera");
            File.WriteAllText(Path.Combine(work, "browser.json"), "{}");
            Check(BrowserSupport.Load(work) == null, "No admite datos corruptos");
            bool rejected = false;
            try { BrowserSupport.ActionUrl("opera", "cmd.exe"); } catch (ArgumentException) { rejected = true; }
            Check(rejected, "Acepta acciones arbitrarias");
            Console.WriteLine("OK: 5 navegadores x 5 acciones ejecutadas en el navegador elegido; tiendas, ajustes, rutas con espacios y persistencia.");
            return 0;
        } catch (Exception error) { Console.Error.WriteLine(error); return 1; }
    }
}
