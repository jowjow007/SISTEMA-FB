// Portal FB para Windows — abre o Portal Fonseca e Braga numa janela própria, sem barra de navegador.
// Usa o motor do Edge que já vem no Windows (WebView2). Um único .exe: as bibliotecas da Microsoft vão embutidas.
// Primeira execução (fora da pasta de instalação): instala em %LOCALAPPDATA%\PortalFB, cria atalhos no menu
// Iniciar e na área de trabalho e registra em "Aplicativos instalados" (desinstala por lá).
// Compilar: app-windows/compilar.ps1
using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Net;
using System.Security.Cryptography;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Win32;

[assembly: AssemblyTitle("Portal FB")]
[assembly: AssemblyProduct("Portal Fonseca e Braga")]
[assembly: AssemblyCompany("Fonseca e Braga")]
[assembly: AssemblyVersion("436.0.0.0")]   // VERSAO_PORTAL
[assembly: AssemblyFileVersion("436.0.0.0")]   // VERSAO_PORTAL

namespace PortalFB
{
    static class Programa
    {
#if TESTE
        // só para o teste automático da atualização (tests/app-windows/): pasta, servidor e registro separados
        public const string PORTAL = "http://127.0.0.1:8770/";
        public const string HOST = "127.0.0.1";
        public static readonly string Pasta = Path.Combine(Path.GetTempPath(), "PortalFBTeste");
        public const string CHAVE = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\PortalFBTeste";
#else
        public const string PORTAL = "https://portal.fonsecaebraga.com.br/";
        public const string HOST = "portal.fonsecaebraga.com.br";
        public static readonly string Pasta = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "PortalFB");
        public const string CHAVE = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\PortalFB";
#endif
        public const string NOME = "Portal FB";
        public const string VERSAO = "436";   // VERSAO_PORTAL (publicar.ps1)
        public static readonly string ExeInstalado = Path.Combine(Pasta, "PortalFB.exe");

        // Nitidez: sem isto o Windows acha que o app não sabe lidar com a escala da tela (125%, 150%…),
        // desenha tudo em 96 dpi e estica a imagem — o texto inteiro do portal fica embaçado.
        [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr valor);
        [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
        [DllImport("user32.dll")] static extern uint GetDpiForSystem();
        // fator da escala da tela (1,25 em 125%) — tamanhos fixos de janela são multiplicados por ele
        // Ícones: o .exe (barra de tarefas, atalhos, fixado) usa o vermelho, portal-fb.ico;
        // a barra de título da janela continua com o ícone antigo, portal-fb-titulo.ico (recurso embutido).
        [DllImport("user32.dll")] static extern IntPtr SendMessage(IntPtr h, int msg, IntPtr w, IntPtr l);
        static Icon iconeTitulo, iconeBarra;
        public static void Icones(Form f)
        {
            // o WinForms pode reaplicar o ícone do formulário ao mostrar a janela: repete uma vez ao aparecer
            if (!(f.Tag is string && (string)f.Tag == "icones")) { if (f.Tag == null) f.Tag = "icones"; f.Shown += delegate { Icones(f); }; }
            try {
                if (iconeBarra == null) iconeBarra = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
                if (iconeTitulo == null)
                    using (Stream st = Assembly.GetExecutingAssembly().GetManifestResourceStream("portal-fb-titulo.ico"))
                        if (st != null) iconeTitulo = new Icon(st, SystemInformation.SmallIconSize);
                if (iconeTitulo != null) SendMessage(f.Handle, 0x80, IntPtr.Zero, iconeTitulo.Handle);    // WM_SETICON, ICON_SMALL: barra de título
                if (iconeBarra != null) SendMessage(f.Handle, 0x80, new IntPtr(1), iconeBarra.Handle);    // ICON_BIG: barra de tarefas e Alt+Tab
            } catch { }
        }
        // respiração do ícone inteiro na barra de tarefas (29/11/2026): troca o ícone grande da janela por quadros mais
        // fortes/mais suaves; null devolve o ícone normal
        public static void IconeGrande(Form f, IntPtr h)
        {
            try { SendMessage(f.Handle, 0x80, new IntPtr(1), h != IntPtr.Zero ? h : (iconeBarra != null ? iconeBarra.Handle : IntPtr.Zero)); } catch { }
        }
        public static float Escala() { try { uint d = GetDpiForSystem(); if (d >= 96) return d / 96f; } catch { } return 1f; }
        static void NitidezNaEscalaDaTela()
        {
            try { if (SetProcessDpiAwarenessContext(new IntPtr(-4))) return; } catch { }   // por monitor, v2 (Windows 10 1703+)
            try { SetProcessDPIAware(); } catch { }
        }

        [STAThread]
        static void Main(string[] args)
        {
            NitidezNaEscalaDaTela();
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            AppDomain.CurrentDomain.AssemblyResolve += ResolverBiblioteca;
            try
            {
                if (args.Length > 0 && args[0] == "--desinstalar") { Desinstalar(); return; }
                string eu = Assembly.GetExecutingAssembly().Location;
                if (!string.Equals(Path.GetFullPath(eu), Path.GetFullPath(ExeInstalado), StringComparison.OrdinalIgnoreCase))
                {
                    string modo = args.Length > 0 ? args[0] : "";
                    Instalar(eu, modo == "--atualizar" || modo == "--atualizar-silencioso", modo == "--atualizar");
                    return;
                }
                // reaberto pelo vigia (a janela travou): dá tempo para o motor antigo do Edge terminar de sair
                if (args.Length > 0 && args[0] == "--reiniciar")
                {
                    if (args.Length > 1) int.TryParse(args[1], out Reinicios);
                    Thread.Sleep(4000);
                }
                // atualização baixada e ainda não aplicada (o computador foi desligado com o app aberto): aplica agora
                if (AplicarPendente(true)) return;
                Iniciar();
            }
            catch (Exception ex)
            {
                Aviso.Mostrar("Não foi possível abrir o Portal FB", ex.Message, "Fechar", null);
            }
        }

        // as bibliotecas do WebView2 vêm embutidas no .exe
        // Elas são gravadas em %LOCALAPPDATA%\PortalFB\bin e carregadas DE LÁ, do jeito normal. Carregar direto da
        // memória (Assembly.Load de bytes) fazia o Windows Defender bloquear o app ("Contebrew.A!ml", 08/11/2026).
        static Assembly ResolverBiblioteca(object s, ResolveEventArgs e)
        {
            string nome = new AssemblyName(e.Name).Name + ".dll";
            using (Stream st = Assembly.GetExecutingAssembly().GetManifestResourceStream(nome))
            {
                if (st == null) return null;
                byte[] b = new byte[st.Length];
                st.Read(b, 0, b.Length);
                string bin = Path.Combine(Pasta, "bin");
                Directory.CreateDirectory(bin);
                string destino = Path.Combine(bin, nome);
                if (!File.Exists(destino) || new FileInfo(destino).Length != b.Length) File.WriteAllBytes(destino, b);
                return Assembly.LoadFrom(destino);
            }
        }

        static void ExtrairLoader()
        {
            string bin = Path.Combine(Pasta, "bin");
            Directory.CreateDirectory(bin);
            string destino = Path.Combine(bin, "WebView2Loader.dll");
            using (Stream st = Assembly.GetExecutingAssembly().GetManifestResourceStream("WebView2Loader.dll"))
            {
                byte[] b = new byte[st.Length];
                st.Read(b, 0, b.Length);
                if (!File.Exists(destino) || new FileInfo(destino).Length != b.Length) File.WriteAllBytes(destino, b);
            }
        }

        // O Windows guarda em cache a figura do atalho (inclusive o fixado na barra de tarefas) pelo caminho "PortalFB.exe,0":
        // trocar o ícone dentro do .exe não muda o que aparece. Uma vez por troca de ícone, grava o ícone vermelho num arquivo
        // com nome novo, aponta para ele os atalhos do app (menu Iniciar, área de trabalho e fixados na barra) e avisa o Windows.
        const string ICONE_MARCA = "barra-celular-3";
        [DllImport("shell32.dll")] static extern void SHChangeNotify(int evento, uint flags, IntPtr a, IntPtr b);
        static void AtualizarIconeDosAtalhos()
        {
#if TESTE
            return;
#endif
            try
            {
                using (RegistryKey k = Registry.CurrentUser.CreateSubKey(@"Software\PortalFB"))
                {
                    if ((k.GetValue("IconeAtalhos") as string) == ICONE_MARCA) return;
                    string ico = Path.Combine(Pasta, "icone-" + ICONE_MARCA + ".ico");
                    using (Stream st = Assembly.GetExecutingAssembly().GetManifestResourceStream("portal-fb-barra.ico"))
                    {
                        if (st == null) return;
                        using (FileStream f = File.Create(ico)) st.CopyTo(f);
                    }
                    var atalhos = new System.Collections.Generic.List<string> {
                        Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), NOME + ".lnk"),
                        Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), NOME + ".lnk") };
                    string fixados = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), @"Microsoft\Internet Explorer\Quick Launch\User Pinned\TaskBar");
                    if (Directory.Exists(fixados)) atalhos.AddRange(Directory.GetFiles(fixados, "*.lnk"));
                    Type t = Type.GetTypeFromProgID("WScript.Shell");
                    object shell = Activator.CreateInstance(t);
                    foreach (string a in atalhos)
                    {
                        if (!File.Exists(a)) continue;
                        try
                        {
                            object lnk = t.InvokeMember("CreateShortcut", BindingFlags.InvokeMethod, null, shell, new object[] { a });
                            Type tl = lnk.GetType();
                            string alvo = tl.InvokeMember("TargetPath", BindingFlags.GetProperty, null, lnk, null) as string;
                            if (!string.Equals(alvo, ExeInstalado, StringComparison.OrdinalIgnoreCase)) continue;   // só atalhos deste app
                            tl.InvokeMember("IconLocation", BindingFlags.SetProperty, null, lnk, new object[] { ico + ",0" });
                            tl.InvokeMember("Save", BindingFlags.InvokeMethod, null, lnk, null);
                        }
                        catch { }
                    }
                    SHChangeNotify(0x08000000, 0, IntPtr.Zero, IntPtr.Zero);   // SHCNE_ASSOCCHANGED: o Windows relê os ícones
                    k.SetValue("IconeAtalhos", ICONE_MARCA);
                }
            }
            catch { }
        }

        [MethodImpl(MethodImplOptions.NoInlining)]
        static void Iniciar()
        {
            ExtrairLoader();
            ThreadPool.QueueUserWorkItem(delegate { AtualizarIconeDosAtalhos(); });
            Microsoft.Web.WebView2.Core.CoreWebView2Environment.SetLoaderDllFolderPath(Path.Combine(Pasta, "bin"));
            string versao = null;
            try { versao = Microsoft.Web.WebView2.Core.CoreWebView2Environment.GetAvailableBrowserVersionString(); } catch { }
            if (string.IsNullOrEmpty(versao))
            {
                if (Aviso.Mostrar("Falta um componente do Windows",
                    "Este computador não tem o Microsoft Edge WebView2, que o Portal FB usa. Abra a página oficial da Microsoft, instale e abra o Portal FB de novo.",
                    "Abrir a página da Microsoft", "Agora não"))
                    AbrirFora("https://go.microsoft.com/fwlink/p/?LinkId=2124703");
                return;
            }
            Application.Run(new Janela(PORTAL, true));
        }

        public static void AbrirFora(string url)
        {
            try { Process.Start(new ProcessStartInfo(url) { UseShellExecute = true }); } catch { }
        }

        // ---------- vigia de travamento ----------
        // 18 e 19/11/2026: a janela ficou "Não está respondendo" esperando o motor do Edge (relatório do Windows
        // AppHangXProcB1, "Waiting on msedgewebview2.exe") e nada destravava — nem fechar e abrir de novo, porque o app
        // novo reaproveita o motor que ficou preso (mesma pasta de dados). Uma linha separada pergunta à janela a cada
        // poucos segundos se ela está viva; ~45 s sem resposta: encerra o motor preso, abre o app de novo e anota em
        // travamentos.txt. Tudo do portal fica no servidor, então reabrir não perde nada. Com o computador suspenso
        // a linha também para, então a suspensão não conta como travamento. Até 3 reaberturas seguidas (< 10 min).
#if TESTE
        const int VIGIA_INTERVALO = 2000, VIGIA_FALTAS = 5;
#else
        const int VIGIA_INTERVALO = 5000, VIGIA_FALTAS = 9;
#endif
        public static int Reinicios;          // quantas vezes seguidas o vigia já reabriu o app
        public static int PidMotor;           // processo principal do motor do Edge desta janela
        public static readonly string ArqTravamentos = Path.Combine(Pasta, "travamentos.txt");

        public static void Vigiar(Form janela)
        {
            var t = new Thread(delegate ()
            {
                int faltas = 0;
                while (true)
                {
                    var viva = new int[1];
                    try { janela.BeginInvoke((Action)delegate { Interlocked.Exchange(ref viva[0], 1); }); }
                    catch { return; }   // janela já fechada
                    Thread.Sleep(VIGIA_INTERVALO);
                    if (Saindo || janela.IsDisposed) return;
                    if (Interlocked.CompareExchange(ref viva[0], 0, 0) == 1) { faltas = 0; continue; }
                    if (++faltas < VIGIA_FALTAS) continue;
                    bool seguido = (DateTime.Now - Process.GetCurrentProcess().StartTime).TotalMinutes < 10;
                    int proximo = seguido ? Reinicios + 1 : 1;
                    bool reabre = proximo <= 3;
                    try
                    {
                        File.AppendAllText(ArqTravamentos, DateTime.Now.ToString("dd/MM/yyyy HH:mm:ss") + "  v" + VERSAO +
                            "  janela sem responder ~" + (VIGIA_INTERVALO * VIGIA_FALTAS / 1000) + " s" +
                            (reabre ? "; motor do Edge encerrado e app reaberto (" + proximo + "ª seguida)" : "; já reabriu 3 vezes seguidas, não reabre mais") + "\r\n");
                    }
                    catch { }
                    if (!reabre) { faltas = int.MinValue / 2; continue; }
                    Saindo = true;
                    try { if (PidMotor > 0) Process.GetProcessById(PidMotor).Kill(); } catch { }
                    try { Process.Start(new ProcessStartInfo(ExeInstalado, "--reiniciar " + proximo) { UseShellExecute = true }); } catch { }
                    try { Process.GetCurrentProcess().Kill(); } catch { }
                    return;
                }
            }) { IsBackground = true, Name = "vigia" };
            t.Start();
        }

        // ---------- atualização automática (silenciosa) ----------
        // O portal publica baixar/versao.json ({"versao": 209, "sha256": "..."}) junto com o .exe. Enquanto o app está
        // aberto, ele baixa a versão nova em segundo plano e confere o SHA-256; ao FECHAR o app, a versão nova se
        // instala sozinha (sem perguntar nada). Se o computador for desligado antes, ela é aplicada ao abrir.
        // O download é feito pelo próprio app (não pelo navegador), então não passa pelo aviso do SmartScreen.
        static readonly string PastaAtualizacao = Path.Combine(Pasta, "atualizacao");
        static readonly string ArqPendente = Path.Combine(PastaAtualizacao, "PortalFB.exe");
        static readonly string ArqInfo = Path.Combine(PastaAtualizacao, "pendente.txt");   // "versao;sha256"

        static string Sha256(string arq)
        {
            using (var sha = SHA256.Create()) using (var st = File.OpenRead(arq))
                return BitConverter.ToString(sha.ComputeHash(st)).Replace("-", "").ToLowerInvariant();
        }

        // true se havia atualização válida e o instalador foi disparado (o app atual deve sair)
        public static bool AplicarPendente(bool reabrir)
        {
            try
            {
                if (!File.Exists(ArqInfo) || !File.Exists(ArqPendente))
                {
                    // sobra de uma atualização já aplicada
                    if (!File.Exists(ArqInfo) && File.Exists(ArqPendente)) { try { Directory.Delete(PastaAtualizacao, true); } catch { } }
                    return false;
                }
                string[] info = File.ReadAllText(ArqInfo).Trim().Split(';');
                int nova, minha;
                if (info.Length < 2 || !int.TryParse(info[0], out nova) || !int.TryParse(VERSAO, out minha) || nova <= minha || Sha256(ArqPendente) != info[1])
                {
                    try { Directory.Delete(PastaAtualizacao, true); } catch { }   // já aplicada, antiga ou corrompida
                    return false;
                }
                File.Delete(ArqInfo);   // aplica uma vez só
                Process.Start(new ProcessStartInfo(ArqPendente, reabrir ? "--atualizar" : "--atualizar-silencioso") { UseShellExecute = true });
                return true;
            }
            catch { return false; }
        }

        public static void VerificarAtualizacao()
        {
            ThreadPool.QueueUserWorkItem(delegate { BaixarAtualizacao(); });
        }

        // fechando para instalar a versão nova (botão "Atualizar o app"): não tentar aplicar de novo ao fechar a janela
        public static bool Saindo;

        // "pronto" = versão nova baixada e conferida (pendente.txt gravado); "nada" = já está na última; "erro" = sem internet etc.
        public static string BaixarAtualizacao()
        {
                try
                {
                    ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12;
                    string json;
                    using (var wc = new WebClient())
                    {
                        wc.CachePolicy = new System.Net.Cache.RequestCachePolicy(System.Net.Cache.RequestCacheLevel.NoCacheNoStore);
                        json = wc.DownloadString(PORTAL + "baixar/versao.json?t=" + DateTime.UtcNow.Ticks);
                    }
                    Match mv = Regex.Match(json, "\"versao\"\\s*:\\s*(\\d+)"), mh = Regex.Match(json, "\"sha256\"\\s*:\\s*\"([0-9a-fA-F]{64})\"");
                    int nova, minha;
                    if (!mv.Success || !mh.Success || !int.TryParse(mv.Groups[1].Value, out nova) || !int.TryParse(VERSAO, out minha)) return "erro";
                    if (nova <= minha) return "nada";
                    string sha = mh.Groups[1].Value.ToLowerInvariant();
                    if (File.Exists(ArqInfo) && File.ReadAllText(ArqInfo).Trim() == nova + ";" + sha) return "pronto";   // já baixada
                    Directory.CreateDirectory(PastaAtualizacao);
                    string tmp = ArqPendente + ".baixando";
                    using (var wc = new WebClient())
                    {
                        wc.CachePolicy = new System.Net.Cache.RequestCachePolicy(System.Net.Cache.RequestCacheLevel.NoCacheNoStore);
                        wc.DownloadFile(PORTAL + "baixar/PortalFB.exe?v=" + nova, tmp);
                    }
                    if (Sha256(tmp) != sha) { File.Delete(tmp); return "erro"; }   // arquivo corrompido ou trocado: não instala
                    if (File.Exists(ArqPendente)) File.Delete(ArqPendente);
                    File.Move(tmp, ArqPendente);
                    File.WriteAllText(ArqInfo, nova + ";" + sha);
                    return "pronto";
                }
                catch { return "erro"; }   // sem internet ou portal fora do ar: tenta de novo mais tarde
        }

        // ---------- instalação ----------
        static void Instalar(string origem, bool atualizando, bool reabrir)
        {
            Directory.CreateDirectory(Pasta);
            // se o app estiver aberto, fecha antes de trocar o arquivo
            foreach (Process p in Process.GetProcessesByName("PortalFB"))
            {
                try { if (p.Id != Process.GetCurrentProcess().Id && string.Equals(p.MainModule.FileName, ExeInstalado, StringComparison.OrdinalIgnoreCase)) { p.CloseMainWindow(); p.WaitForExit(4000); } } catch { }
            }
            // o app antigo pode levar alguns segundos para soltar o arquivo
            for (int i = 0; ; i++)
            {
                try { File.Copy(origem, ExeInstalado, true); break; }
                catch (IOException) { if (i >= 30) throw; Thread.Sleep(500); }
                catch (UnauthorizedAccessException) { if (i >= 30) throw; Thread.Sleep(500); }
            }
            CriarAtalho(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), NOME + ".lnk"));
            CriarAtalho(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), NOME + ".lnk"));
            using (RegistryKey k = Registry.CurrentUser.CreateSubKey(CHAVE))
            {
                k.SetValue("DisplayName", "Portal Fonseca e Braga");
                k.SetValue("DisplayVersion", "v" + VERSAO);
                k.SetValue("Publisher", "Fonseca e Braga");
                k.SetValue("DisplayIcon", ExeInstalado);
                k.SetValue("InstallLocation", Pasta);
                k.SetValue("UninstallString", "\"" + ExeInstalado + "\" --desinstalar");
                k.SetValue("NoModify", 1, RegistryValueKind.DWord);
                k.SetValue("NoRepair", 1, RegistryValueKind.DWord);
                k.SetValue("EstimatedSize", (int)(new FileInfo(ExeInstalado).Length / 1024), RegistryValueKind.DWord);
            }
            if (atualizando) { if (reabrir) Process.Start(new ProcessStartInfo(ExeInstalado) { UseShellExecute = true }); return; }
#if TESTE
            Process.Start(new ProcessStartInfo(ExeInstalado) { UseShellExecute = true }); return;
#endif
            if (Aviso.Mostrar("Portal FB instalado",
                "O atalho \"Portal FB\" está na área de trabalho e no menu Iniciar. O app abre o portal do escritório numa janela própria e atualiza sozinho.",
                "Abrir o Portal", "Fechar"))
                Process.Start(new ProcessStartInfo(ExeInstalado) { UseShellExecute = true });
        }

        static void CriarAtalho(string caminho)
        {
#if TESTE
            return;
#endif
            try
            {
                Type t = Type.GetTypeFromProgID("WScript.Shell");
                object shell = Activator.CreateInstance(t);
                object lnk = t.InvokeMember("CreateShortcut", BindingFlags.InvokeMethod, null, shell, new object[] { caminho });
                Type tl = lnk.GetType();
                tl.InvokeMember("TargetPath", BindingFlags.SetProperty, null, lnk, new object[] { ExeInstalado });
                tl.InvokeMember("WorkingDirectory", BindingFlags.SetProperty, null, lnk, new object[] { Pasta });
                tl.InvokeMember("IconLocation", BindingFlags.SetProperty, null, lnk, new object[] { ExeInstalado + ",0" });
                tl.InvokeMember("Description", BindingFlags.SetProperty, null, lnk, new object[] { "Portal Fonseca e Braga" });
                tl.InvokeMember("Save", BindingFlags.InvokeMethod, null, lnk, null);
            }
            catch { }
        }

        static void Desinstalar()
        {
            if (!Aviso.Mostrar("Desinstalar o Portal FB?",
                "O app sai deste computador, junto com os dados guardados para uso sem internet. Nada muda no portal, que continua no navegador.",
                "Desinstalar", "Cancelar")) return;
            foreach (string atalho in new string[] {
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), NOME + ".lnk"),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), NOME + ".lnk") })
            {
                try { if (File.Exists(atalho)) File.Delete(atalho); } catch { }
            }
            try { Registry.CurrentUser.DeleteSubKeyTree(CHAVE, false); } catch { }
            // a pasta (com o próprio .exe) é apagada logo depois que este processo terminar
            Process.Start(new ProcessStartInfo("cmd.exe", "/c timeout /t 3 /nobreak >nul & rmdir /s /q \"" + Pasta + "\"")
                { CreateNoWindow = true, UseShellExecute = false, WindowStyle = ProcessWindowStyle.Hidden });
            Aviso.Mostrar("Portal FB desinstalado", "Para instalar de novo, baixe o app em portal.fonsecaebraga.com.br/baixar/PortalFB.exe.", "Fechar", null);
        }
    }

    // ---------- tela de aviso com a logo (instalação, desinstalação, erros) ----------
    class Aviso : Form
    {
        static readonly Color Fundo = Color.FromArgb(22, 16, 16), Painel = Color.FromArgb(33, 25, 24),
            Texto = Color.FromArgb(236, 230, 225), Suave = Color.FromArgb(176, 166, 161), Vinho = Color.FromArgb(184, 54, 46);

        [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr h, int attr, ref int valor, int tamanho);

        // true = botão principal
        public static bool Mostrar(string titulo, string texto, string principal, string secundario)
        {
            using (var f = new Aviso(titulo, texto, principal, secundario)) return f.ShowDialog() == DialogResult.OK;
        }

        Aviso(string titulo, string texto, string principal, string secundario)
        {
            Text = Programa.NOME;
            try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { }
            FormBorderStyle = FormBorderStyle.FixedSingle;
            MaximizeBox = false; MinimizeBox = false;
            StartPosition = FormStartPosition.CenterScreen;
            BackColor = Fundo; ForeColor = Texto;
            Font = new Font("Segoe UI", 10f);
            AutoScaleDimensions = new SizeF(96F, 96F);   // desenhado para 100%; o WinForms amplia para a escala da tela
            AutoScaleMode = AutoScaleMode.Dpi;
            ClientSize = new Size(520, 300);
            ShowInTaskbar = true;
            TopMost = true;

            var logo = new PictureBox { SizeMode = PictureBoxSizeMode.Zoom, Location = new Point(32, 28), Size = new Size(250, 58), BackColor = Color.Transparent };
            using (Stream st = Assembly.GetExecutingAssembly().GetManifestResourceStream("logo.png"))
                if (st != null) logo.Image = Image.FromStream(st);
            var linha = new Panel { Location = new Point(32, 102), Size = new Size(456, 1), BackColor = Color.FromArgb(70, 236, 230, 225) };
            var lt = new Label { Text = titulo, Location = new Point(30, 118), Size = new Size(460, 32), Font = new Font("Segoe UI Semibold", 14f), ForeColor = Texto };
            var lx = new Label { Text = texto, Location = new Point(32, 154), Size = new Size(456, 70), ForeColor = Suave };
            Controls.AddRange(new Control[] { logo, linha, lt, lx });

            var ok = Botao(principal, true);
            ok.DialogResult = DialogResult.OK;
            AcceptButton = ok;
            int x = 488 - ok.Width;
            ok.Location = new Point(x, 240);
            Controls.Add(ok);
            if (secundario != null)
            {
                var cancelar = Botao(secundario, false);
                cancelar.DialogResult = DialogResult.Cancel;
                CancelButton = cancelar;
                cancelar.Location = new Point(x - 10 - cancelar.Width, 240);
                Controls.Add(cancelar);
            }
            else CancelButton = ok;
            Shown += delegate { TopMost = false; Activate(); ok.Focus(); };
        }

        Button Botao(string txt, bool principal)
        {
            var b = new Button { Text = txt, AutoSize = true, AutoSizeMode = AutoSizeMode.GrowAndShrink, Padding = new Padding(14, 6, 14, 6),
                FlatStyle = FlatStyle.Flat, Cursor = Cursors.Hand, Font = new Font("Segoe UI Semibold", 10f),
                BackColor = principal ? Vinho : Painel, ForeColor = principal ? Color.White : Texto };
            b.FlatAppearance.BorderColor = principal ? Vinho : Color.FromArgb(90, 80, 78);
            b.FlatAppearance.MouseOverBackColor = principal ? Color.FromArgb(201, 70, 60) : Color.FromArgb(51, 37, 36);
            b.PerformLayout();
            b.Size = b.GetPreferredSize(Size.Empty);
            return b;
        }

        // barra de título escura no Windows 11 (combina com o portal)
        protected override void OnHandleCreated(EventArgs e)
        {
            base.OnHandleCreated(e);
            Programa.Icones(this);
            try { int sim = 1; DwmSetWindowAttribute(Handle, 20, ref sim, 4); } catch { }
            // Windows 11: barra na mesma cor do topo do portal (some visualmente), texto claro
            try { int cor = 33 | (21 << 8) | (21 << 16), texto = 225 | (230 << 8) | (236 << 16);
                  DwmSetWindowAttribute(Handle, 35, ref cor, 4); DwmSetWindowAttribute(Handle, 34, ref cor, 4); DwmSetWindowAttribute(Handle, 36, ref texto, 4); } catch { }
        }
    }

    // ---------- número de mensagens não lidas do chat sobre o ícone da barra de tarefas ----------
    // O portal manda "naolidas:N"; o Windows mostra um pequeno ícone sobreposto (ITaskbarList3.SetOverlayIcon).
    [ComImport, Guid("ea1afb91-9e28-4b86-90e9-9e9f8a5eefaf"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface ITaskbarList3
    {
        void HrInit(); void AddTab(IntPtr hwnd); void DeleteTab(IntPtr hwnd); void ActivateTab(IntPtr hwnd); void SetActiveAlt(IntPtr hwnd);
        void MarkFullscreenWindow(IntPtr hwnd, [MarshalAs(UnmanagedType.Bool)] bool tela);
        void SetProgressValue(IntPtr hwnd, ulong feito, ulong total); void SetProgressState(IntPtr hwnd, int estado);
        void RegisterTab(IntPtr aba, IntPtr janela); void UnregisterTab(IntPtr aba); void SetTabOrder(IntPtr aba, IntPtr antes);
        void SetTabActive(IntPtr aba, IntPtr janela, uint reservado);
        void ThumbBarAddButtons(IntPtr hwnd, uint qtd, IntPtr botoes); void ThumbBarUpdateButtons(IntPtr hwnd, uint qtd, IntPtr botoes);
        void ThumbBarSetImageList(IntPtr hwnd, IntPtr lista);
        void SetOverlayIcon(IntPtr hwnd, IntPtr icone, [MarshalAs(UnmanagedType.LPWStr)] string descricao);
    }
    [ComImport, Guid("56FDF344-FD6D-11d0-958A-006097C9A090"), ClassInterface(ClassInterfaceType.None)]
    class TaskbarListCom { }

    static class SeloNaBarra
    {
        [DllImport("user32.dll")] static extern bool DestroyIcon(IntPtr h);
        [StructLayout(LayoutKind.Sequential)]
        struct FLASHWINFO { public uint cbSize; public IntPtr hwnd; public uint dwFlags; public uint uCount; public uint dwTimeout; }
        [DllImport("user32.dll")] static extern bool FlashWindowEx(ref FLASHWINFO info);
        [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();

        // mensagem nova com o app em segundo plano (27/11/2026): em vez do pisca-pisca laranja do Windows (irregular),
        // o selo vermelho com o número "respira" sobre o ícone da barra de tarefas (acende e apaga devagar, ~2 s por
        // ciclo) até a pessoa abrir a janela; aí volta ao selo parado.
        static System.Windows.Forms.Timer respiro;
        static IntPtr[] quadros;
        static string quadrosDe = null;
        static int fase = 0;
        static Form janelaRespiro;
        const int QUADROS = 24;
        public static void Piscar(Form janela)
        {
            try
            {
                // 29/11/2026: respira enquanto houver mensagem não lida e o app NÃO estiver na frente (antes só começava
                // quando chegava mensagem nova com o app em segundo plano — quem já tinha não lidas nunca via)
                if (ultimo <= 0) return;
                janelaRespiro = janela;
                if (respiro == null)
                {
                    respiro = new System.Windows.Forms.Timer { Interval = 115 };   // ~2,8 s por ciclo (24 quadros)
                    respiro.Tick += delegate { Respirar(); };
                    janela.Activated += delegate { Pausar(); };
                }
                if (!respiro.Enabled) { fase = 0; emPausa = false; respiro.Start(); }
            }
            catch { }
        }
        static void Respirar()
        {
            try
            {
                if (janelaRespiro == null || ultimo <= 0) { PararRespiro(); return; }
                if (GetForegroundWindow() == janelaRespiro.Handle) { Pausar(); return; }   // app na frente: parado
                emPausa = false;
                // 28/11/2026 (teste pedido pelo usuário): destaque do próprio Windows no botão inteiro do app, uma vez a
                // cada saída da frente; o Windows mantém aceso até a pessoa abrir a janela
                if (!destacado)
                {
                    destacado = true;
                    var f = new FLASHWINFO { hwnd = janelaRespiro.Handle, dwFlags = 2 | 12, uCount = 0, dwTimeout = 900 };   // FLASHW_TRAY | FLASHW_TIMERNOFG; 900 ms por piscada (o padrão do Windows é ~530 ms; usuário pediu mais lento)
                    f.cbSize = (uint)Marshal.SizeOf(typeof(FLASHWINFO));
                    FlashWindowEx(ref f);
                }
                string txt = ultimo > 99 ? "99+" : ultimo.ToString();
                if (quadrosDe != txt)
                {
                    LimparQuadros();
                    quadros = new IntPtr[QUADROS];
                    for (int i = 0; i < QUADROS; i++)
                    {
                        double k = (1 - Math.Cos(2 * Math.PI * i / QUADROS)) / 2;   // 0 → 1 → 0, suave
                        quadros[i] = Desenhar(txt, (int)Math.Round(70 + 185 * k));
                    }
                    quadrosDe = txt;
                }
                if (barra == null) { barra = (ITaskbarList3)new TaskbarListCom(); barra.HrInit(); }
                barra.SetOverlayIcon(janelaRespiro.Handle, quadros[fase % QUADROS], ultimo + (ultimo == 1 ? " mensagem não lida" : " mensagens não lidas"));
                // o ícone inteiro respira junto (mesmo ritmo do selo)
                if (quadrosIcone == null) quadrosIcone = QuadrosDoIcone();
                if (quadrosIcone != null) Programa.IconeGrande(janelaRespiro, quadrosIcone[fase % QUADROS]);
                fase++;
            }
            catch { PararRespiro(); }
        }
        static IntPtr[] quadrosIcone;
        static bool emPausa, destacado;
        // app na frente: ícone normal e selo parado (o relógio continua, para voltar a respirar quando sair da frente)
        static void Pausar()
        {
            if (emPausa) return;
            emPausa = true; fase = 0; destacado = false;
            try
            {
                if (janelaRespiro != null) Programa.IconeGrande(janelaRespiro, IntPtr.Zero);
                if (janelaRespiro != null && barra != null && ultimo > 0) barra.SetOverlayIcon(janelaRespiro.Handle, iconeAtual, ultimo + (ultimo == 1 ? " mensagem não lida" : " mensagens não lidas"));
            }
            catch { }
        }
        // quadros do ícone inteiro: do mais suave (35%) ao cheio (100%) e de volta
        static IntPtr[] QuadrosDoIcone()
        {
            try
            {
                int lado = Math.Max(32, (int)Math.Round(32 * Programa.Escala()));
                Bitmap orig;
                using (Stream st = Assembly.GetExecutingAssembly().GetManifestResourceStream("portal-fb-barra.ico"))
                {
                    if (st == null) return null;
                    using (var ic = new Icon(st, lado, lado)) orig = ic.ToBitmap();
                }
                var q = new IntPtr[QUADROS];
                for (int i = 0; i < QUADROS; i++)
                {
                    double k = (1 - Math.Cos(2 * Math.PI * i / QUADROS)) / 2;
                    float alfa = (float)(1 - 0.65 * k);   // começa cheio, vai a 35% e volta
                    using (var bmp = new Bitmap(orig.Width, orig.Height, System.Drawing.Imaging.PixelFormat.Format32bppArgb))
                    using (var g = Graphics.FromImage(bmp))
                    using (var at = new System.Drawing.Imaging.ImageAttributes())
                    {
                        var cm = new System.Drawing.Imaging.ColorMatrix(); cm.Matrix33 = alfa; at.SetColorMatrix(cm);
                        g.Clear(Color.Transparent);
                        g.DrawImage(orig, new Rectangle(0, 0, orig.Width, orig.Height), 0, 0, orig.Width, orig.Height, GraphicsUnit.Pixel, at);
                        q[i] = bmp.GetHicon();
                    }
                }
                orig.Dispose();
                return q;
            }
            catch { return null; }
        }
        static void PararRespiro()
        {
            try
            {
                if (respiro != null) respiro.Stop();
                if (janelaRespiro != null) Programa.IconeGrande(janelaRespiro, IntPtr.Zero);
                // sem mais não lidas: apaga o destaque do botão
                if (janelaRespiro != null && destacado) { var f = new FLASHWINFO { hwnd = janelaRespiro.Handle, dwFlags = 0 }; f.cbSize = (uint)Marshal.SizeOf(typeof(FLASHWINFO)); FlashWindowEx(ref f); }
                destacado = false;
                if (janelaRespiro != null && barra != null)
                    barra.SetOverlayIcon(janelaRespiro.Handle, ultimo > 0 ? iconeAtual : IntPtr.Zero, ultimo > 0 ? ultimo + (ultimo == 1 ? " mensagem não lida" : " mensagens não lidas") : "");
            }
            catch { }
        }
        static void LimparQuadros()
        {
            if (quadros != null) foreach (var q in quadros) if (q != IntPtr.Zero) DestroyIcon(q);
            quadros = null; quadrosDe = null;
        }
        static ITaskbarList3 barra;
        static IntPtr iconeAtual = IntPtr.Zero;
        static int ultimo = -1;

        public static void Mostrar(Form janela, int n)
        {
            if (n < 0) n = 0;
            if (n == ultimo) return;
            try
            {
                if (barra == null) { barra = (ITaskbarList3)new TaskbarListCom(); barra.HrInit(); }
                IntPtr novo = n > 0 ? Desenhar(n > 99 ? "99+" : n.ToString()) : IntPtr.Zero;
                barra.SetOverlayIcon(janela.Handle, novo, n > 0 ? n + (n == 1 ? " mensagem não lida" : " mensagens não lidas") : "");
                if (iconeAtual != IntPtr.Zero) DestroyIcon(iconeAtual);
                iconeAtual = novo;
                ultimo = n;
                if (n == 0) PararRespiro(); else { emPausa = false; Piscar(janela); }
            }
            catch { /* Windows sem barra de tarefas compatível: fica só o número no título da janela */ }
        }

        static IntPtr Desenhar(string txt) { return Desenhar(txt, 255); }
        // alfa: 255 = selo cheio; menor = mais transparente (usado na respiração)
        static IntPtr Desenhar(string txt, int alfa)
        {
            int lado = Math.Max(16, (int)Math.Round(16 * Programa.Escala()));   // o selo tem 16 px na escala 100%
            using (var bmp = new Bitmap(lado, lado, System.Drawing.Imaging.PixelFormat.Format32bppArgb))
            using (var g = Graphics.FromImage(bmp))
            {
                g.SmoothingMode = System.Drawing.Drawing2D.SmoothingMode.AntiAlias;
                g.TextRenderingHint = System.Drawing.Text.TextRenderingHint.AntiAliasGridFit;
                g.Clear(Color.Transparent);
                using (var fundo = new SolidBrush(Color.FromArgb(alfa, 229, 57, 53))) g.FillEllipse(fundo, 0, 0, lado - 1, lado - 1);
                using (var borda = new Pen(Color.FromArgb(alfa, 255, 255, 255), Math.Max(1f, lado / 16f))) g.DrawEllipse(borda, 0.5f, 0.5f, lado - 2, lado - 2);
                float tam = lado * (txt.Length > 2 ? 0.36f : txt.Length > 1 ? 0.48f : 0.62f);
                using (var fonte = new Font("Segoe UI", tam, FontStyle.Bold, GraphicsUnit.Pixel))
                using (var fmt = new StringFormat { Alignment = StringAlignment.Center, LineAlignment = StringAlignment.Center })
                using (var letra = new SolidBrush(Color.FromArgb(Math.Min(255, alfa + 40), 255, 255, 255)))
                    g.DrawString(txt, fonte, letra, new RectangleF(0, 0, lado, lado + 1), fmt);
                return bmp.GetHicon();
            }
        }
    }

    // ---------- janela do app ----------
    class Janela : Form
    {
        static Microsoft.Web.WebView2.Core.CoreWebView2Environment ambiente;
        readonly Microsoft.Web.WebView2.WinForms.WebView2 web = new Microsoft.Web.WebView2.WinForms.WebView2();
        readonly bool principal;
        readonly string inicial;
        static readonly string ArqJanela = Path.Combine(Programa.Pasta, "janela.txt");

        public Janela(string url, bool ehPrincipal)
        {
            principal = ehPrincipal;
            inicial = url;
            Text = "Portal Fonseca e Braga";
            BackColor = Color.FromArgb(22, 16, 16);
            try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { }
            StartPosition = FormStartPosition.CenterScreen;
            float esc = Programa.Escala();
            Size = ehPrincipal ? new Size((int)(1360 * esc), (int)(860 * esc)) : new Size((int)(1000 * esc), (int)(760 * esc));
            MinimumSize = new Size((int)(380 * esc), (int)(480 * esc));
            web.Dock = DockStyle.Fill;
            web.DefaultBackgroundColor = Color.FromArgb(22, 16, 16);
            Controls.Add(web);
            if (principal) RestaurarJanela();
            Load += async delegate { await Preparar(); };
            FormClosing += delegate { if (principal) GuardarJanela(); };
            FormClosed += delegate { if (principal && !Programa.Saindo) Programa.AplicarPendente(false); };
        }

        // janela aberta pelo portal (impressão, termo, login do Google): o WebView2 entrega a nova janela já preparada
        public Task<Microsoft.Web.WebView2.Core.CoreWebView2> PrepararComoFilha()
        {
            return MotorUmaVez().ContinueWith(t => web.CoreWebView2, TaskScheduler.FromCurrentSynchronizationContext());
        }

        Task motor;
        Task MotorUmaVez() { if (motor == null) motor = PrepararMotor(); return motor; }

        async Task PrepararMotor()
        {
            if (ambiente == null)
            {
                var opcoes = new Microsoft.Web.WebView2.Core.CoreWebView2EnvironmentOptions();
                ambiente = await Microsoft.Web.WebView2.Core.CoreWebView2Environment.CreateAsync(null, Path.Combine(Programa.Pasta, "Dados"), opcoes);
            }
            await web.EnsureCoreWebView2Async(ambiente);
            var s = web.CoreWebView2.Settings;
            s.UserAgent = s.UserAgent + " PortalFBApp/" + Programa.VERSAO;   // o portal reconhece o app (modo offline)
            s.AreDevToolsEnabled = false;
            s.IsStatusBarEnabled = false;
            s.IsGeneralAutofillEnabled = true;
            s.IsPasswordAutosaveEnabled = true;
            web.CoreWebView2.DocumentTitleChanged += delegate { Text = string.IsNullOrEmpty(web.CoreWebView2.DocumentTitle) ? "Portal Fonseca e Braga" : web.CoreWebView2.DocumentTitle; };
            web.CoreWebView2.NewWindowRequested += NovaJanela;
            web.CoreWebView2.NavigationStarting += Navegando;
            web.CoreWebView2.PermissionRequested += Permissao;
            web.CoreWebView2.WindowCloseRequested += delegate { if (!principal) Close(); };
            web.CoreWebView2.WebMessageReceived += MensagemDaPagina;
            if (principal)
            {
                try { Programa.PidMotor = (int)web.CoreWebView2.BrowserProcessId; } catch { }
                Programa.Vigiar(this);
            }
        }

        // botão "Atualizar o app" do portal: o próprio app baixa a versão nova (confere o SHA-256), fecha e reabre já
        // atualizado. Sem instalador na pasta Downloads e sem aviso do Windows. Só aceita pedido de página do portal.
        void MensagemDaPagina(object s, Microsoft.Web.WebView2.Core.CoreWebView2WebMessageReceivedEventArgs e)
        {
            Uri u;
            if (!Uri.TryCreate(e.Source, UriKind.Absolute, out u) || !DoPortal(u)) return;
            string msg;
            try { msg = e.TryGetWebMessageAsString(); } catch { return; }
            if (msg != null && msg.StartsWith("naolidas:"))
            {
                int n;
                if (principal && int.TryParse(msg.Substring(9), out n)) SeloNaBarra.Mostrar(this, n);
                return;
            }
            if (msg == "piscar") { if (principal) SeloNaBarra.Piscar(this); return; }
#if TESTE
            if (msg == "teste-travar") { Thread.Sleep(60000); return; }   // só no teste automático: simula a janela presa
#endif
            if (msg != "atualizar-agora") return;
            var wv = web.CoreWebView2;
            ThreadPool.QueueUserWorkItem(delegate
            {
                string r = Programa.BaixarAtualizacao();
                try
                {
                    BeginInvoke((Action)delegate
                    {
                        if (r == "pronto" && Programa.AplicarPendente(true)) { Programa.Saindo = true; Application.Exit(); return; }
                        try { wv.PostWebMessageAsString(r == "nada" ? "atualizar-nada" : "atualizar-erro"); } catch { }
                    });
                }
                catch { }
            });
        }

        async Task Preparar()
        {
            await MotorUmaVez();
            if (inicial != null) web.CoreWebView2.Navigate(inicial);
            if (principal)
            {
                var t = new System.Windows.Forms.Timer { Interval = 6000 };
                t.Tick += delegate { t.Interval = 2 * 60 * 60 * 1000; Programa.VerificarAtualizacao(); };
                t.Start();
            }
        }

        static bool DoPortal(Uri u)
        {
            // arquivo montado pela própria página (blob:https://portal…): é do portal, abre no app; o Windows não sabe abrir "blob"
            if (u != null && u.Scheme == "blob" && !Uri.TryCreate(u.OriginalString.Substring(5), UriKind.Absolute, out u)) return false;
            return u != null && (u.Host.Equals(Programa.HOST, StringComparison.OrdinalIgnoreCase) || u.Host.Equals("jowjow007.github.io", StringComparison.OrdinalIgnoreCase));
        }
        // login do Google e do Firebase precisam continuar dentro do app (a janelinha devolve o resultado ao portal)
        static bool LoginDentro(Uri u)
        {
            return u != null && (u.Host.EndsWith("accounts.google.com", StringComparison.OrdinalIgnoreCase)
                || u.Host.EndsWith(".firebaseapp.com", StringComparison.OrdinalIgnoreCase)
                || u.Host.EndsWith("googleusercontent.com", StringComparison.OrdinalIgnoreCase));
        }

        void NovaJanela(object s, Microsoft.Web.WebView2.Core.CoreWebView2NewWindowRequestedEventArgs e)
        {
            Uri u; Uri.TryCreate(e.Uri, UriKind.Absolute, out u);
            bool emBranco = e.Uri == "about:blank" || e.Uri == "" || e.Uri == null;
            bool janelinha = e.WindowFeatures != null && (e.WindowFeatures.HasSize || e.WindowFeatures.HasPosition);
            if (!(emBranco || DoPortal(u) || LoginDentro(u) || janelinha))
            {
                // link comum para fora (WhatsApp, Drive, Astrea…): abre no navegador padrão
                e.Handled = true;
                Programa.AbrirFora(e.Uri);
                return;
            }
            var adiamento = e.GetDeferral();
            var filha = new Janela(null, false);
            if (janelinha && e.WindowFeatures.HasSize)
                filha.Size = new Size((int)(Math.Max(420, e.WindowFeatures.Width + 16) * Programa.Escala()), (int)(Math.Max(480, e.WindowFeatures.Height + 39) * Programa.Escala()));
            filha.Show();
            filha.PrepararComoFilha().ContinueWith(t =>
            {
                try { e.NewWindow = t.Result; e.Handled = true; } catch { }
                adiamento.Complete();
            }, TaskScheduler.FromCurrentSynchronizationContext());
        }

        void Navegando(object s, Microsoft.Web.WebView2.Core.CoreWebView2NavigationStartingEventArgs e)
        {
            Uri u;
            if (!Uri.TryCreate(e.Uri, UriKind.Absolute, out u)) return;
            if (u.Scheme == "mailto" || u.Scheme == "tel" || u.Scheme == "whatsapp")
            {
                e.Cancel = true; Programa.AbrirFora(e.Uri); return;
            }
            // a janela principal só mostra o portal; o resto vai para o navegador
            if (principal && (u.Scheme == "http" || u.Scheme == "https") && !DoPortal(u) && !LoginDentro(u))
            {
                e.Cancel = true; Programa.AbrirFora(e.Uri);
            }
        }

        // câmera (foto do perfil), microfone, localização (registro da assinatura), notificações e área de
        // transferência: liberados só para o próprio portal
        void Permissao(object s, Microsoft.Web.WebView2.Core.CoreWebView2PermissionRequestedEventArgs e)
        {
            Uri u; Uri.TryCreate(e.Uri, UriKind.Absolute, out u);
            if (DoPortal(u)) e.State = Microsoft.Web.WebView2.Core.CoreWebView2PermissionState.Allow;
        }

        // barra de título escura no Windows 11, no tom do portal
        [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr h, int attr, ref int valor, int tamanho);
        protected override void OnHandleCreated(EventArgs e)
        {
            base.OnHandleCreated(e);
            Programa.Icones(this);
            try { int sim = 1; DwmSetWindowAttribute(Handle, 20, ref sim, 4); } catch { }
            // Windows 11: barra na mesma cor do topo do portal (some visualmente), texto claro
            try { int cor = 33 | (21 << 8) | (21 << 16), texto = 225 | (230 << 8) | (236 << 16);
                  DwmSetWindowAttribute(Handle, 35, ref cor, 4); DwmSetWindowAttribute(Handle, 34, ref cor, 4); DwmSetWindowAttribute(Handle, 36, ref texto, 4); } catch { }
        }

        void RestaurarJanela()
        {
            try
            {
                if (!File.Exists(ArqJanela)) return;
                string[] p = File.ReadAllText(ArqJanela).Split(';');
                var r = new Rectangle(int.Parse(p[0]), int.Parse(p[1]), int.Parse(p[2]), int.Parse(p[3]));
                bool visivel = false;
                foreach (Screen sc in Screen.AllScreens) if (sc.WorkingArea.IntersectsWith(r)) visivel = true;
                if (!visivel) return;
                StartPosition = FormStartPosition.Manual;
                Bounds = r;
                if (p.Length > 4 && p[4] == "max") WindowState = FormWindowState.Maximized;
            }
            catch { }
        }

        void GuardarJanela()
        {
            try
            {
                Rectangle r = WindowState == FormWindowState.Normal ? Bounds : RestoreBounds;
                File.WriteAllText(ArqJanela, r.X + ";" + r.Y + ";" + r.Width + ";" + r.Height + ";" + (WindowState == FormWindowState.Maximized ? "max" : "normal"));
            }
            catch { }
        }
    }
}
