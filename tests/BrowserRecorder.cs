using System;
using System.IO;
internal static class BrowserRecorder {
    private static int Main(string[] args) {
        File.WriteAllText(Environment.GetEnvironmentVariable("CLINICAPC_BROWSER_TEST_CAPTURE"), args.Length == 1 ? args[0] : "ERROR");
        return 0;
    }
}
