package app.voidbrowser.mobile;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.view.WindowInsets;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.InputMethodManager;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;
import android.widget.ScrollView;
import org.json.JSONArray;
import org.json.JSONObject;
import java.net.URI;
import java.util.ArrayList;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public final class MainActivity extends Activity {
    private static final int BACKGROUND=Color.rgb(8,8,12), SURFACE=Color.rgb(20,19,30),
        TEXT=Color.rgb(244,244,245), MUTED=Color.rgb(169,162,183), ACCENT=Color.rgb(168,133,255);
    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private final Handler timer = new Handler(Looper.getMainLooper());
    private final ArrayList<String> tabs = new ArrayList<>();
    private final Runnable inboxPoll = new Runnable() {
        @Override public void run() { refreshInboxBadge(); timer.postDelayed(this, 30_000); }
    };
    private int selected;
    private Account account;
    private Updates updater;
    private WebView web;
    private FrameLayout canvas;
    private View home;
    private EditText address;
    private Button inboxButton, tabsButton;
    private ProgressBar progress;
    private View videoFullscreen;
    private WebChromeClient.CustomViewCallback fullscreenCallback;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        account = new Account(this);
        updater = new Updates(this);
        tabs.add("");
        if (state != null) {
            ArrayList<String> saved = state.getStringArrayList("tabs");
            if (saved != null && !saved.isEmpty()) { tabs.clear(); tabs.addAll(saved); }
            selected = Math.max(0, Math.min(tabs.size()-1, state.getInt("selected")));
        }
        getWindow().setStatusBarColor(BACKGROUND);
        getWindow().setNavigationBarColor(BACKGROUND);
        LinearLayout shell=column();
        shell.setBackgroundColor(BACKGROUND);
        shell.setOnApplyWindowInsetsListener((view,insets)->{
            view.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(),
                insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
            return WindowInsets.CONSUMED;
        });
        LinearLayout top=row();
        top.setPadding(dp(9),dp(4),dp(9),dp(4));
        address=field("Szukaj lub wpisz adres",false);
        address.setSingleLine(true);
        address.setImeOptions(EditorInfo.IME_ACTION_GO);
        address.setOnEditorActionListener((v, action, event)->{ addressGo(); return true; });
        top.addView(address,new LinearLayout.LayoutParams(0,dp(45),1));
        top.addView(button("→","Otwórz adres",this::addressGo));
        shell.addView(top);
        progress=new ProgressBar(this,null,android.R.attr.progressBarStyleHorizontal);
        progress.setProgressTintList(android.content.res.ColorStateList.valueOf(ACCENT));
        shell.addView(progress,new LinearLayout.LayoutParams(-1,dp(2)));
        canvas=new FrameLayout(this);
        web=createWeb();
        canvas.addView(web,new FrameLayout.LayoutParams(-1,-1));
        home=homeView();
        canvas.addView(home,new FrameLayout.LayoutParams(-1,-1));
        shell.addView(canvas,new LinearLayout.LayoutParams(-1,0,1));
        LinearLayout bar=row();
        bar.setPadding(dp(5),dp(3),dp(5),dp(3));
        bar.addView(button("‹","Wstecz",this::goBack),weight());
        bar.addView(button("⌂","Nowa karta",()->newTab("")),weight());
        tabsButton=button("1","Karty",this::showTabs);bar.addView(tabsButton,weight());
        inboxButton=button("Odebrane","Odebrane karty",this::showInbox);bar.addView(inboxButton,new LinearLayout.LayoutParams(0,dp(49),1.7f));
        bar.addView(button("⋯","Menu",this::showMenu),weight());
        shell.addView(bar);
        setContentView(shell);
        load(tabs.get(selected));
        timer.postDelayed(()->checkUpdates(false),2000);
    }

    @Override protected void onResume() { super.onResume();timer.removeCallbacks(inboxPoll);timer.post(inboxPoll); }
    @Override protected void onPause() { timer.removeCallbacks(inboxPoll);super.onPause(); }
    @Override protected void onDestroy() { timer.removeCallbacksAndMessages(null);io.shutdownNow();web.destroy();super.onDestroy(); }
    @Override protected void onSaveInstanceState(Bundle out) {
        out.putStringArrayList("tabs", new ArrayList<>(tabs));out.putInt("selected",selected);super.onSaveInstanceState(out);
    }
    @Override public void onBackPressed() {
        if(videoFullscreen!=null)closeFullscreen();else if(home.getVisibility()==View.VISIBLE)super.onBackPressed();else goBack();
    }

    private WebView createWeb() {
        WebView view=new WebView(this);
        view.setBackgroundColor(BACKGROUND);
        WebSettings settings=view.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setSafeBrowsingEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setMediaPlaybackRequiresUserGesture(true);
        view.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView w, WebResourceRequest request) {
                return request.isForMainFrame() && TabLinks.web(request.getUrl().toString())==null;
            }
            @Override public void onPageFinished(WebView w, String url) {
                if (TabLinks.web(url)!=null && url.equals(w.getUrl()) && home.getVisibility()!=View.VISIBLE) {
                    tabs.set(selected,url);
                    if (!address.hasFocus()) address.setText(url);
                }
            }
            @Override public void onSafeBrowsingHit(WebView w, WebResourceRequest r,int type,android.webkit.SafeBrowsingResponse callback) {
                callback.backToSafety(true);
                toast("Android zablokował niebezpieczną stronę.");
            }
        });
        view.setWebChromeClient(new WebChromeClient() {
            @Override public void onPermissionRequest(PermissionRequest request) { request.deny(); }
            @Override public void onShowCustomView(View content,CustomViewCallback callback) {
                if(videoFullscreen!=null){callback.onCustomViewHidden();return;}
                videoFullscreen=content;fullscreenCallback=callback;
                FrameLayout root=findViewById(android.R.id.content);
                root.addView(content,new FrameLayout.LayoutParams(-1,-1));
                content.setBackgroundColor(Color.BLACK);
                getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY |
                    View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION |
                    View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN |
                    View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
            }
            @Override public void onHideCustomView(){closeFullscreen();}
            @Override public void onProgressChanged(WebView w, int value) {
                progress.setProgress(value);
                progress.setVisibility(value<100 && home.getVisibility()!=View.VISIBLE?View.VISIBLE:View.INVISIBLE);
            }
        });
        return view;
    }

    private void closeFullscreen(){
        if(videoFullscreen==null)return;
        FrameLayout root=findViewById(android.R.id.content);
        root.removeView(videoFullscreen);
        videoFullscreen=null;
        getWindow().getDecorView().setSystemUiVisibility(0);
        WebChromeClient.CustomViewCallback callback=fullscreenCallback;
        fullscreenCallback=null;
        if(callback!=null)callback.onCustomViewHidden();
    }

    private View homeView() {
        ScrollView scroll=new ScrollView(this);
        scroll.setFillViewport(true);
        LinearLayout inner=column();
        inner.setGravity(Gravity.CENTER_VERTICAL);
        inner.setPadding(dp(23),dp(28),dp(23),dp(28));
        GradientDrawable backdrop=new GradientDrawable(GradientDrawable.Orientation.TL_BR,
            new int[]{Color.rgb(27,17,45),BACKGROUND,BACKGROUND});
        inner.setBackground(backdrop);
        TextView word=label("◉  VOID BROWSER",15,ACCENT);
        word.setLetterSpacing(.15f);
        inner.addView(word);
        TextView title=label("Beyond the\nordinary.",48,TEXT);
        title.setTypeface(Typeface.create("sans-serif",Typeface.BOLD));
        title.setPadding(0,dp(18),0,dp(13));
        inner.addView(title);
        inner.addView(label("Otwórz kartę lub odbierz ją z komputera.",16,MUTED));
        LinearLayout quick=row();quick.setPadding(0,dp(18),0,0);
        quick.addView(button("YouTube","Otwórz YouTube",()->load("https://m.youtube.com/")),weight());
        quick.addView(button("Void Account","Void Account",this::showAccount),weight());
        inner.addView(quick);
        inner.addView(button("Odebrane z komputera","Odebrane z komputera",this::showInbox));
        scroll.addView(inner);
        return scroll;
    }

    private void addressGo() {
        String query=address.getText().toString().trim();
        if (query.isEmpty()) return;
        if (!query.contains(" ") && query.matches("[a-zA-Z0-9.-]+\\.[a-zA-Z]{2,}([/:?#].*)?")) query="https://"+query;
        if (TabLinks.web(query)==null) {
            if (query.matches("^[a-zA-Z][a-zA-Z0-9+.-]*:.*")) { toast("Obsługiwane są adresy HTTP i HTTPS.");return; }
            query="https://duckduckgo.com/?q="+Uri.encode(query);
        }
        ((InputMethodManager)getSystemService(Context.INPUT_METHOD_SERVICE)).hideSoftInputFromWindow(address.getWindowToken(),0);
        address.clearFocus();load(query);
    }

    private void load(String url) {
        if (url.isEmpty()) { web.stopLoading();web.loadUrl("about:blank");home.setVisibility(View.VISIBLE);address.setText(""); }
        else if (TabLinks.web(url)!=null) { home.setVisibility(View.GONE);address.setText(url);web.loadUrl(url); }
        else { toast("Nieobsługiwany adres."); return; }
        tabs.set(selected,url);tabsButton.setText(Integer.toString(tabs.size()));
    }

    private void newTab(String url) {
        if (tabs.size()>=24) { toast("Możesz otworzyć do 24 kart.");return; }
        tabs.add("");selected=tabs.size()-1;web.clearHistory();load(url);
    }
    private void goBack() { if (home.getVisibility()!=View.VISIBLE&&web.canGoBack()) web.goBack();else load(""); }
    private void showTabs() {
        String[] names=new String[tabs.size()];
        for(int i=0;i<names.length;i++) names[i]=tabs.get(i).isEmpty()?"Nowa karta":tabs.get(i);
        new AlertDialog.Builder(this).setTitle("Karty").setSingleChoiceItems(names,selected,(d,index)->{
            selected=index;web.stopLoading();web.clearHistory();load(tabs.get(index));d.dismiss();
        }).setPositiveButton("Nowa", (d,w)->newTab("")).setNegativeButton("Zamknij bieżącą",(d,w)->{
            tabs.remove(selected);if(tabs.isEmpty()) tabs.add("");
            selected=Math.min(selected,tabs.size()-1);web.stopLoading();web.clearHistory();load(tabs.get(selected));
        }).show();
    }

    private void showMenu() {
        new AlertDialog.Builder(this).setTitle("Void Browser").setItems(
            new String[]{"Wyślij kartę na PC","Odebrane z PC","Void Account","Sprawdź aktualizacje"},
            (dialog,index)->{if(index==0) send();else if(index==1) showInbox();else if(index==2) showAccount();else checkUpdates(true);}).show();
    }

    private void showAccount() {
        submit(()-> {
            if(account.token()==null) {ui(this::credentials);return;}
            JSONObject reply=account.request("me",null);
            JSONObject user=reply.optJSONObject("account");
            if(user==null){ui(this::credentials);return;}
            ui(()->new AlertDialog.Builder(this).setTitle("Void Account").setMessage(user.optString("username"))
                .setPositiveButton("Zamknij",null).setNegativeButton("Wyloguj",(d,w)->submit(()->{
                    try{account.request("logout",new JSONObject());}finally{account.clear();ui(()->{inboxButton.setText("Odebrane");toast("Wylogowano.");});}
                })).show());
        });
    }

    private void credentials() {
        LinearLayout fields=column();fields.setPadding(dp(22),dp(8),dp(22),0);
        EditText login=field("Login",false), password=field("Hasło",true);
        fields.addView(login);fields.addView(password);
        AlertDialog dialog=new AlertDialog.Builder(this).setTitle("Void Account")
            .setMessage("Użyj tego samego konta co w Void Browser na PC.").setView(fields)
            .setPositiveButton("Zaloguj",null).setNeutralButton("Utwórz konto",null).setNegativeButton("Wróć",null).create();
        dialog.setOnShowListener(ignored->{
            dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v->authenticate(dialog,login,password,"login"));
            dialog.getButton(AlertDialog.BUTTON_NEUTRAL).setOnClickListener(v->authenticate(dialog,login,password,"register"));
        });
        dialog.show();
    }

    private void authenticate(AlertDialog dialog,EditText login,EditText password,String action) {
        String user=login.getText().toString().trim(), secret=password.getText().toString();
        if (!user.matches("[A-Za-z0-9._-]{3,30}") || secret.getBytes(java.nio.charset.StandardCharsets.UTF_8).length>72 ||
            secret.codePointCount(0,secret.length())<(action.equals("register")?12:1)) {
            toast("Sprawdź login i długość hasła.");return;
        }
        dialog.getButton(AlertDialog.BUTTON_POSITIVE).setEnabled(false);
        dialog.getButton(AlertDialog.BUTTON_NEUTRAL).setEnabled(false);
        submit(()->{
            String result;
            try {
                JSONObject reply=account.auth(action,user,secret);
                result=reply.optJSONObject("account")==null?reply.optString("error","service_unavailable"):"ok";
            } catch (Exception error) {result="service_unavailable";}
            String status=result;
            ui(()->{
                if(status.equals("ok")){ password.setText("");dialog.dismiss();toast("Zalogowano do Void Account.");refreshInboxBadge(); }
                else {
                    dialog.getButton(AlertDialog.BUTTON_POSITIVE).setEnabled(true);
                    dialog.getButton(AlertDialog.BUTTON_NEUTRAL).setEnabled(true);
                    toast(errorText(status));
                }
            });
        });
    }

    private void send() {
        String url=web.getUrl();
        URI current=TabLinks.web(url);
        if(current==null||home.getVisibility()==View.VISIBLE){toast("Najpierw otwórz stronę.");return;}
        String raw=web.getTitle();
        String title=raw==null?"":raw.codePoints().limit(49).collect(StringBuilder::new,StringBuilder::appendCodePoint,StringBuilder::append).toString();
        if(TabLinks.videoId(current).isEmpty()){send(url,title,-1);return;}
        web.evaluateJavascript("(()=>{const v=document.querySelector('video.html5-main-video')||document.querySelector('video');return v&&v.readyState>0&&Number.isFinite(v.duration)?Math.floor(v.currentTime):-1;})()", result->{
            if(!url.equals(web.getUrl())){toast("Karta zmieniła się. Spróbuj ponownie.");return;}
            int seconds;
            try {seconds=Integer.parseInt(result);}catch(NumberFormatException e){seconds=-1;}
            send(url,title,seconds);
        });
    }
    private void send(String url,String title,int seconds){
        submit(()->{
            JSONObject reply=account.request("tabs-send",new JSONObject().put("url",url).put("title",title).put("seconds",seconds>=0?seconds:JSONObject.NULL));
            ui(()->{if(reply.optBoolean("ok"))toast("Wysłano na PC"+(seconds>=0?" · "+time(seconds):""));
                else if("not_signed_in".equals(reply.optString("error"))) credentials(); else toast(errorText(reply.optString("error")));});
        });
    }

    private void refreshInboxBadge(){
        if(isFinishing() || io.isShutdown()) return;
        io.execute(()->{
            if(account.token()==null) return;
            try {
                JSONArray list=account.request("tabs-list",null).optJSONArray("tabs");
                if(list!=null)ui(()->inboxButton.setText(list.length()==0?"Odebrane":"Odebrane "+list.length()));
            } catch(Exception ignored){}
        });
    }
    private void showInbox(){
        submit(()->{
            JSONObject reply=account.request("tabs-list",null);JSONArray items=reply.optJSONArray("tabs");
            if(items==null){ui(()->{if("not_signed_in".equals(reply.optString("error")))credentials();else toast(errorText(reply.optString("error")));});return;}
            ui(()->{
                if(items.length()==0){toast("Nie ma kart wysłanych z PC.");return;}
                String[] names=new String[items.length()];
                for(int i=0;i<names.length;i++){JSONObject item=items.optJSONObject(i);if(item==null){names[i]="";continue;}
                    String title=item.optString("title");int seconds=item.optInt("seconds",-1);
                    names[i]=(title.isEmpty()?item.optString("url"):title)+(seconds>=0?" · "+time(seconds):"");}
                new AlertDialog.Builder(this).setTitle("Odebrane z PC").setItems(names,(d,i)->{
                    JSONObject item=items.optJSONObject(i);if(item==null)return;
                    String url=TabLinks.resume(item.optString("url"),item.optInt("seconds",-1));
                    if(TabLinks.web(url)==null||tabs.size()>=24)return;
                    newTab(url);
                    submit(()->{account.request("tabs-ack",new JSONObject().put("id",item.optString("id")));refreshInboxBadge();});
                }).setNegativeButton("Zamknij",null).show();
            });
        });
    }

    private void checkUpdates(boolean manual){updater.check(manual,io);}
    private interface Task {void run() throws Exception;}
    private void submit(Task task){
        if(io.isShutdown())return;
        io.execute(()->{try{task.run();}catch(Exception error){ui(()->toast("Nie można połączyć się z usługą Void."));}});
    }
    private void ui(Runnable run){runOnUiThread(()->{if(!isFinishing()&&!isDestroyed())run.run();});}
    private String time(int seconds){return (seconds/60)+":"+String.format(java.util.Locale.ROOT,"%02d",seconds%60);}
    private String errorText(String error){
        switch(error){case "invalid_credentials":return "Nieprawidłowy login lub hasło.";
        case "username_unavailable":return "Ta nazwa jest już zajęta.";
        case "rate_limited":return "Za dużo prób. Spróbuj później.";
        case "invalid_tab":return "Tego adresu nie można wysłać.";
        default:return "Operacja nie powiodła się.";}
    }
    void toast(String message){Toast.makeText(this,message,Toast.LENGTH_SHORT).show();}
    private int dp(int value){return Math.round(value*getResources().getDisplayMetrics().density);}
    private LinearLayout row(){LinearLayout view=new LinearLayout(this);view.setGravity(Gravity.CENTER_VERTICAL);return view;}
    private LinearLayout column(){LinearLayout view=new LinearLayout(this);view.setOrientation(LinearLayout.VERTICAL);return view;}
    private LinearLayout.LayoutParams weight(){return new LinearLayout.LayoutParams(0,dp(49),1);}
    private TextView label(String body,int size,int color){TextView v=new TextView(this);v.setText(body);v.setTextSize(size);v.setTextColor(color);return v;}
    private GradientDrawable fill(int color,int radius){GradientDrawable value=new GradientDrawable();value.setColor(color);value.setCornerRadius(dp(radius));return value;}
    private Button button(String text,String label,Runnable action){
        Button btn=new Button(this);btn.setText(text);btn.setTextSize(text.length()<3?21:13);btn.setAllCaps(false);btn.setTextColor(ACCENT);
        btn.setContentDescription(label);btn.setMinWidth(0);btn.setPadding(dp(7),0,dp(7),0);btn.setBackground(fill(SURFACE,11));btn.setOnClickListener(v->action.run());return btn;
    }
    private EditText field(String hint,boolean secret){
        EditText input=new EditText(this);input.setHint(hint);input.setTextSize(15);input.setTextColor(TEXT);input.setHintTextColor(MUTED);
        input.setPadding(dp(11),dp(8),dp(11),dp(8));input.setBackground(fill(SURFACE,10));
        input.setInputType(InputType.TYPE_CLASS_TEXT|(secret?InputType.TYPE_TEXT_VARIATION_PASSWORD:InputType.TYPE_TEXT_VARIATION_URI));return input;
    }
}
