// Windows local player for the unpacked static site. Uses .NET Framework 4.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Threading;

class PlayLocal {
    static readonly string Root = AppDomain.CurrentDomain.BaseDirectory;
    static readonly Dictionary<string,string> Files = new Dictionary<string,string>(StringComparer.Ordinal);
    static readonly Dictionary<string,string> Types = new Dictionary<string,string> {
        {".html","text/html; charset=utf-8"}, {".js","text/javascript; charset=utf-8"},
        {".css","text/css; charset=utf-8"}, {".json","application/json"},
        {".png","image/png"}, {".webp","image/webp"}, {".jpg","image/jpeg"},
        {".glb","model/gltf-binary"}, {".bin","application/octet-stream"}
    };
    static int port;
    static void Reply(Stream s, string status, string mime, long size) {
        byte[] bytes=Encoding.ASCII.GetBytes("HTTP/1.1 "+status+"\r\nConnection: close\r\nCache-Control: no-store\r\nContent-Type: "+mime+"\r\nContent-Length: "+size+"\r\n\r\n");
        s.Write(bytes,0,bytes.Length);
    }
    static void Serve(object client) {
        using (TcpClient c=(TcpClient)client) {
            try {
                c.ReceiveTimeout=5000;
                c.SendTimeout=15000;
                using(NetworkStream s=c.GetStream())
                using(StreamReader reader=new StreamReader(s,Encoding.ASCII)) {
                    string first=reader.ReadLine();
                    if(first==null)return;
                    string[] parts=first.Split(' ');
                    string host="",header;
                    for(int i=0;i<80 && !String.IsNullOrEmpty(header=reader.ReadLine());i++)
                        if(header.StartsWith("Host:",StringComparison.OrdinalIgnoreCase))host=header.Substring(5).Trim();
                    if(parts.Length!=3 || host!="127.0.0.1:"+port || (parts[0]!="GET" && parts[0]!="HEAD")) {
                        Reply(s,"400 Bad Request","text/plain",0);
                        return;
                    }
                    string key=Uri.UnescapeDataString(parts[1].Split('?')[0]),file;
                    if(key=="/"||key=="/sim"||key=="/sim/")key="/sim/index.html";
                    if(!Files.TryGetValue(key,out file)){
                        Reply(s,"404 Not Found","text/plain",0);
                        return;
                    }
                    using(FileStream stream=File.OpenRead(file)) {
                        Reply(s,"200 OK",Types[Path.GetExtension(file).ToLowerInvariant()],stream.Length);
                        if(parts[0]=="GET")stream.CopyTo(s);
                    }
                }
            } catch(IOException){} catch(SocketException){} catch(UriFormatException){} catch(ObjectDisposedException){}
        }
    }
    static int Main(string[] args) {
        if(!File.Exists(Path.Combine(Root,"sim","index.html")) || !Directory.Exists(Path.Combine(Root,"data","sim"))) {
            Console.WriteLine("Extract all files before starting. Press Enter to close.");
            Console.ReadLine();
            return 1;
        }
        foreach(string sub in new[]{"sim",Path.Combine("data","sim")})
            foreach(string path in Directory.GetFiles(Path.Combine(Root,sub),"*",SearchOption.AllDirectories))
                if(Types.ContainsKey(Path.GetExtension(path).ToLowerInvariant()))
                    Files["/"+path.Substring(Root.Length).Replace('\\','/')]=path;
        TcpListener listener=null;
        for(port=5291;port<5391;port++){
            listener=new TcpListener(IPAddress.Loopback,port);
            try{listener.Start();break;}catch(SocketException){listener.Stop();}
        }
        if(port==5391)return 2;
        string url="http://127.0.0.1:"+port+"/sim/?autostart=1&trail=d14-qingyun&atmo=morning";
        Console.Title="BEIDAHU | Local ski simulator";
        Console.WriteLine("BEIDAHU     D14\n"+url+"\n\nKeep this window open while playing. Press Ctrl+C to stop.\nV Camera    F3 FPS    L Trails    Space Jump    P Photo");
        if(args.Length==0) {
            try { Process.Start(new ProcessStartInfo(url){UseShellExecute=true}); }
            catch(System.ComponentModel.Win32Exception){Console.WriteLine("Open the link above in your browser.");}
        }
        while(true)ThreadPool.QueueUserWorkItem(Serve,listener.AcceptTcpClient());
    }
}
