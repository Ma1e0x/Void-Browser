package app.voidbrowser.mobile;

import android.app.AlertDialog;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.net.Uri;
import android.provider.Settings;
import org.json.JSONObject;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.concurrent.ExecutorService;
import javax.net.ssl.HttpsURLConnection;

final class Updates {
    private static final String MANIFEST=Account.BASE+"android-release.php";
    private final MainActivity activity;
    private boolean busy;
    Updates(MainActivity activity){this.activity=activity;}

    void check(boolean manual,ExecutorService executor){
        if(busy)return;
        long now=System.currentTimeMillis();
        android.content.SharedPreferences prefs=activity.getSharedPreferences("void-update",0);
        if(!manual && now-prefs.getLong("checked",0)<6*3600000L && prefs.getLong("installed",0)==installed())return;
        busy=true;
        executor.execute(()->{
            try{
                JSONObject metadata=manifest();
                String version=metadata.getString("version");
                long code=versionCode(version);
                boolean pending=code>installed() && prepare(metadata,version,code);
                if(code>installed()&&!pending)throw new IllegalStateException("Update integrity");
                prefs.edit().putLong("checked",now).putLong("installed",installed()).apply();
                activity.runOnUiThread(()->{
                    if(activity.isDestroyed()||activity.isFinishing())return;
                    if(pending)new AlertDialog.Builder(activity).setTitle("Void Browser "+version)
                        .setMessage("Pobrano i sprawdzono aktualizację. Android poprosi o potwierdzenie instalacji.")
                        .setPositiveButton("Zainstaluj",(dialog,which)->install()).setNegativeButton("Później",null).show();
                    else if(manual)activity.toast("Masz najnowszą wersję.");
                });
            }catch(Exception error){if(manual)activity.runOnUiThread(()->activity.toast("Nie udało się potwierdzić aktualizacji."));}
            finally{activity.runOnUiThread(()->busy=false);}
        });
    }

    private static JSONObject manifest()throws Exception{
        HttpsURLConnection c=Account.connect(MANIFEST);
        try{
            if(c.getResponseCode()!=200)throw new IllegalStateException("Update manifest");
            try(InputStream input=c.getInputStream()){return new JSONObject(Account.read(input,8192)).getJSONObject("release");}
        }finally{c.disconnect();}
    }
    private long installed(){
        try{return activity.getPackageManager().getPackageInfo(activity.getPackageName(),0).getLongVersionCode();}
        catch(PackageManager.NameNotFoundException error){throw new IllegalStateException(error);}
    }

    private static long versionCode(String version){
        if(!version.matches("(0|[1-9][0-9]{0,2})\\.(0|[1-9][0-9]{0,2})\\.(0|[1-9][0-9]{0,2})"))throw new IllegalStateException("Version");
        String[] parts=version.split("\\.");
        return 1000000L*Integer.parseInt(parts[0])+1000L*Integer.parseInt(parts[1])+Integer.parseInt(parts[2]);
    }
    private boolean verifiedSigner(File file,long version)throws Exception{
        PackageManager manager=activity.getPackageManager();
        PackageInfo apk=manager.getPackageArchiveInfo(file.getAbsolutePath(),PackageManager.GET_SIGNING_CERTIFICATES);
        if(apk==null||!activity.getPackageName().equals(apk.packageName)||apk.getLongVersionCode()!=version||apk.signingInfo==null)return false;
        PackageInfo own=manager.getPackageInfo(activity.getPackageName(),PackageManager.GET_SIGNING_CERTIFICATES);
        if(own.signingInfo==null)return false;
        Signature[] wanted=own.signingInfo.getApkContentsSigners();
        return wanted.length==1 && Arrays.equals(wanted,apk.signingInfo.getApkContentsSigners());
    }
    private boolean prepare(JSONObject metadata,String version,long code)throws Exception{
        long size=metadata.getLong("bytes");
        String sha=metadata.getString("sha256"), expected=MANIFEST+"?download="+version;
        if(size<10000||size>32*1024*1024||!sha.matches("[a-f0-9]{64}")||!expected.equals(metadata.getString("url")))return false;
        File path=UpdateProvider.file(activity), temp=new File(path.getParentFile(),"void-pending.apk");
        HttpsURLConnection c=Account.connect(expected);
        try{
            if(c.getResponseCode()!=200)return false;
            MessageDigest hash=MessageDigest.getInstance("SHA-256");
            long total=0;
            try(InputStream stream=c.getInputStream();FileOutputStream output=new FileOutputStream(temp)){
                byte[] buffer=new byte[32768];int length;
                while((length=stream.read(buffer))!=-1){
                    total+=length;if(total>size)return false;
                    hash.update(buffer,0,length);output.write(buffer,0,length);
                }
            }
            StringBuilder hex=new StringBuilder();for(byte b:hash.digest())hex.append(String.format(java.util.Locale.ROOT,"%02x",b&255));
            if(total!=size||!sha.contentEquals(hex)||!verifiedSigner(temp,code))return false;
            android.system.Os.rename(temp.getAbsolutePath(),path.getAbsolutePath());
            return true;
        }finally{c.disconnect();if(temp.exists())temp.delete();}
    }
    private void install(){
        if(!activity.getPackageManager().canRequestPackageInstalls()){
            new AlertDialog.Builder(activity).setTitle("Zezwól na aktualizacje Void")
                .setMessage("Zezwól aplikacji Void Browser na instalowanie własnych aktualizacji i ponownie wybierz Sprawdź aktualizacje.")
                .setPositiveButton("Ustawienia systemu",(d,w)->{
                    try{activity.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,Uri.parse("package:"+activity.getPackageName())));}
                    catch(android.content.ActivityNotFoundException e){activity.toast("Otwórz ustawienia instalowania aplikacji w Androidzie.");}
                }).setNegativeButton("Anuluj",null).show();return;
        }
        Intent intent=new Intent(Intent.ACTION_VIEW).setDataAndType(UpdateProvider.APK,"application/vnd.android.package-archive")
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        try{activity.startActivity(intent);}catch(android.content.ActivityNotFoundException error){activity.toast("Instalator Androida jest niedostępny.");}
    }
}
