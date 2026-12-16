package app.voidbrowser.mobile;

import android.app.Activity;
import android.app.Dialog;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.ColorDrawable;
import android.graphics.drawable.RippleDrawable;
import android.content.res.ColorStateList;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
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
import android.widget.ImageView;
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
    private static final int BACKGROUND=0xff08080c, SURFACE=0xff12121a, LINE=0xff2a2436,
        TEXT=0xfff4f4f5, MUTED=0xffa5a2b3, ACCENT=0xffcbb8ff, GLOW=0xff8b5cf6;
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
        top.setPadding(dp(12),dp(7),dp(12),dp(7));
        address=field("Szukaj lub wpisz adres",false);
        address.setSingleLine(true);
        address.setImeOptions(EditorInfo.IME_ACTION_GO);
        address.setOnEditorActionListener((v, action, event)->{ addressGo(); return true; });
        top.addView(address,new LinearLayout.LayoutParams(0,dp(48),1));
        LinearLayout.LayoutParams goSize=new LinearLayout.LayoutParams(dp(48),dp(48));
        goSize.setMarginStart(dp(6));
        top.addView(button("→","Otwórz adres",this::addressGo),goSize);
        shell.addView(top);
        progress=new ProgressBar(this,null,android.R.attr.progressBarStyleHorizontal);
        progress.setProgressTintList(ColorStateList.valueOf(GLOW));
        shell.addView(progress,new LinearLayout.LayoutParams(-1,dp(2)));
        canvas=new FrameLayout(this);
        web=createWeb();
        canvas.addView(web,new FrameLayout.LayoutParams(-1,-1));
        home=homeView();
        canvas.addView(home,new FrameLayout.LayoutParams(-1,-1));
        shell.addView(canvas,new LinearLayout.LayoutParams(-1,0,1));
        LinearLayout bar=row();
        bar.setPadding(dp(8),dp(6),dp(8),dp(6));
        bar.addView(button("‹","Wstecz",this::goBack),weight());
        bar.addView(button("+","Nowa karta",()->newTab("")),weight());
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
        inner.setPadding(dp(22),dp(26),dp(22),dp(26));
        GradientDrawable backdrop=new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM,
            new int[]{0xff241536,0xff0f0b18,BACKGROUND});
        inner.setBackground(backdrop);
        ImageView mark=new ImageView(this);
        mark.setImageResource(R.drawable.void_icon);
        inner.addView(mark,new LinearLayout.LayoutParams(dp(64),dp(64)));
        TextView title=heading("Beyond the",42,TEXT);
        title.setPadding(0,dp(12),0,0);
        inner.addView(title);
        inner.addView(heading("ordinary.",42,ACCENT));
        TextView intro=label("Przeglądaj i przenoś karty między telefonem a komputerem.",15,MUTED);
        intro.setPadding(0,dp(10),0,dp(21));
        inner.addView(intro);
        LinearLayout.LayoutParams inboxSize=new LinearLayout.LayoutParams(-1,-2);
        inboxSize.bottomMargin=dp(7);
        inner.addView(actionRow("⇄","Odebrane z PC","Otwórz kartę wysłaną z komputera",this::showInbox),inboxSize);
        inner.addView(actionRow("↗","YouTube",null,()->load("https://m.youtube.com/")));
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
        Sheet sheet=new Sheet("Karty",null);
        for(int i=0;i<tabs.size();i++) {
            int index=i;
            String url=tabs.get(i);
            sheet.add(actionRow(i==selected?"●":"○",url.isEmpty()?"Nowa karta":host(url),url.isEmpty()?null:url,()->{
                selected=index;web.stopLoading();web.clearHistory();load(tabs.get(index));sheet.dialog.dismiss();
            }));
        }
        sheet.footer.addView(button("Zamknij bieżącą","Zamknij bieżącą kartę",()->{
            tabs.remove(selected);if(tabs.isEmpty()) tabs.add("");
            selected=Math.min(selected,tabs.size()-1);web.stopLoading();web.clearHistory();load(tabs.get(selected));sheet.dialog.dismiss();
        }),weight());
        sheet.footer.addView(primary("Nowa karta",()->{newTab("");sheet.dialog.dismiss();}),weight());
        sheet.show();
    }

    private void showMenu() {
        Sheet sheet=new Sheet("Menu",null);
        sheet.action("↗","Wyślij kartę na PC","Zapisz też czas odtwarzania YouTube",this::send);
        sheet.action("⇄","Odebrane z PC",null,this::showInbox);
        sheet.action("○","Void Account",null,this::showAccount);
        sheet.action("↓","Sprawdź aktualizacje",null,()->checkUpdates(true));
        sheet.show();
    }

    private void showAccount() {
        submit(()-> {
            if(account.token()==null) {ui(this::credentials);return;}
            JSONObject reply=account.request("me",null);
            JSONObject user=reply.optJSONObject("account");
            if(user==null){ui(this::credentials);return;}
            ui(()->{
                Sheet sheet=new Sheet("Void Account","Zalogowano jako "+user.optString("username"));
                sheet.action("↪","Wyloguj się",null,()->submit(()->{
                    try{account.request("logout",new JSONObject());}finally{account.clear();ui(()->{inboxButton.setText("Odebrane");toast("Wylogowano.");});}
                }));
                sheet.show();
            });
        });
    }

    private void credentials() {
        Sheet sheet=new Sheet("Void Account","Użyj tego samego konta co na komputerze.");
        EditText login=field("Login",false), password=field("Hasło",true);
        login.setAutofillHints(View.AUTOFILL_HINT_USERNAME);
        password.setAutofillHints(View.AUTOFILL_HINT_PASSWORD);
        sheet.add(login);sheet.add(password);
        Button enter=primary("Zaloguj się",()->{});
        Button register=button("Utwórz konto","Utwórz konto",()->{});
        enter.setOnClickListener(v->authenticate(sheet,login,password,enter,register,"login"));
        register.setOnClickListener(v->authenticate(sheet,login,password,enter,register,"register"));
        sheet.footer.addView(register,weight());
        sheet.footer.addView(enter,weight());
        sheet.show();
    }

    private void authenticate(Sheet sheet,EditText login,EditText password,Button enter,Button register,String action) {
        String user=login.getText().toString().trim(), secret=password.getText().toString();
        if (!user.matches("[A-Za-z0-9._-]{3,30}") || secret.getBytes(java.nio.charset.StandardCharsets.UTF_8).length>72 ||
            secret.codePointCount(0,secret.length())<(action.equals("register")?12:1)) {
            toast("Sprawdź login i długość hasła.");return;
        }
        enter.setEnabled(false);
        register.setEnabled(false);
        submit(()->{
            String result;
            try {
                JSONObject reply=account.auth(action,user,secret);
                result=reply.optJSONObject("account")==null?reply.optString("error","service_unavailable"):"ok";
            } catch (Exception error) {result="service_unavailable";}
            String status=result;
            ui(()->{
                if(status.equals("ok")){ password.setText("");sheet.dialog.dismiss();toast("Zalogowano do Void Account.");refreshInboxBadge(); }
                else {
                    enter.setEnabled(true);
                    register.setEnabled(true);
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
                Sheet sheet=new Sheet("Odebrane z PC",items.length()==0?"Wyślij kartę z komputera. Pojawi się w tej skrzynce.":null);
                for(int i=0;i<items.length();i++) {
                    JSONObject item=items.optJSONObject(i);
                    if(item==null) continue;
                    String title=item.optString("title"), source=item.optString("url");
                    int seconds=item.optInt("seconds",-1);
                    sheet.action(seconds>=0?"▶":"↗",title.isEmpty()?host(source):title,
                        host(source)+(seconds>=0?" · "+time(seconds):""),()->{
                            String url=TabLinks.resume(source,seconds);
                            if(TabLinks.web(url)==null||tabs.size()>=24){toast("Nie można teraz otworzyć tej karty.");return;}
                            newTab(url);
                            submit(()->{account.request("tabs-ack",new JSONObject().put("id",item.optString("id")));refreshInboxBadge();});
                        });
                }
                sheet.show();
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
    void confirm(String title,String message,String action,Runnable callback) {
        Sheet sheet=new Sheet(title,message);
        sheet.footer.addView(button("Później","Później",sheet.dialog::dismiss),weight());
        sheet.footer.addView(primary(action,()->{sheet.dialog.dismiss();callback.run();}),weight());
        sheet.show();
    }
    private String host(String url) {
        URI parsed=TabLinks.web(url);
        return parsed==null?url:parsed.getHost();
    }
    private final class Sheet {
        private final Dialog dialog=new Dialog(MainActivity.this);
        private final LinearLayout content=column(), footer=row(), panel=column();

        Sheet(String title,String subtitle) {
            dialog.requestWindowFeature(Window.FEATURE_NO_TITLE);
            FrameLayout frame=new FrameLayout(MainActivity.this);
            frame.setPadding(dp(9),dp(10),dp(9),dp(8));
            Window window=dialog.getWindow();
            window.setBackgroundDrawable(new ColorDrawable(Color.TRANSPARENT));
            window.setDimAmount(.64f);
            window.setGravity(Gravity.BOTTOM|Gravity.CENTER_HORIZONTAL);
            window.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE|WindowManager.LayoutParams.SOFT_INPUT_STATE_ALWAYS_HIDDEN);
            panel.setPadding(dp(15),dp(12),dp(15),dp(13));
            panel.setBackground(fill(0xff16131e,23,LINE));
            panel.setFocusableInTouchMode(true);
            frame.addView(panel,new FrameLayout.LayoutParams(-1,-2));
            LinearLayout header=row();
            TextView heading=heading(title,24,TEXT);
            heading.setAccessibilityHeading(true);
            header.addView(heading,new LinearLayout.LayoutParams(0,-2,1));
            header.addView(button("×","Zamknij",dialog::dismiss),new LinearLayout.LayoutParams(dp(46),dp(46)));
            panel.addView(header);
            if(subtitle!=null) {
                TextView caption=label(subtitle,14,MUTED);
                caption.setPadding(0,dp(5),0,dp(12));
                panel.addView(caption);
            }
            ScrollView scroll=new ScrollView(MainActivity.this) {
                @Override protected void onMeasure(int width,int height) {
                    int limit=Math.round(getResources().getDisplayMetrics().heightPixels*.49f);
                    int cap=MeasureSpec.getMode(height)==MeasureSpec.UNSPECIFIED?limit:Math.min(limit,MeasureSpec.getSize(height));
                    super.onMeasure(width,MeasureSpec.makeMeasureSpec(cap,MeasureSpec.AT_MOST));
                }
            };
            content.setPadding(0,dp(5),0,0);
            scroll.setVerticalScrollBarEnabled(false);
            scroll.addView(content);
            panel.addView(scroll,new LinearLayout.LayoutParams(-1,-2,1));
            panel.addView(footer);
            dialog.setContentView(frame);
        }

        void add(View view) {
            LinearLayout.LayoutParams params=new LinearLayout.LayoutParams(-1,-2);
            params.bottomMargin=dp(6);
            content.addView(view,params);
        }

        void action(String icon,String title,String subtitle,Runnable action) {
            add(actionRow(icon,title,subtitle,()->{dialog.dismiss();action.run();}));
        }

        void show() {
            dialog.show();
            dialog.getWindow().setLayout(Math.min(getResources().getDisplayMetrics().widthPixels,dp(540)),-2);
            panel.requestFocus();
        }
    }

    void toast(String message){Toast.makeText(this,message,Toast.LENGTH_SHORT).show();}
    private int dp(int value){return Math.round(value*getResources().getDisplayMetrics().density);}
    private LinearLayout row(){LinearLayout view=new LinearLayout(this);view.setGravity(Gravity.CENTER_VERTICAL);return view;}
    private LinearLayout column(){LinearLayout view=new LinearLayout(this);view.setOrientation(LinearLayout.VERTICAL);return view;}
    private LinearLayout.LayoutParams weight(){LinearLayout.LayoutParams size=new LinearLayout.LayoutParams(0,dp(49),1);size.setMarginStart(dp(2));size.setMarginEnd(dp(2));return size;}
    private TextView label(String body,int size,int color){TextView v=new TextView(this);v.setText(body);v.setTextSize(size);v.setTextColor(color);return v;}
    private TextView heading(String text,int size,int color){TextView view=label(text,size,color);view.setTypeface(Typeface.create("sans-serif-medium",Typeface.NORMAL));return view;}
    private GradientDrawable fill(int color,int radius,int border){GradientDrawable value=new GradientDrawable();value.setColor(color);value.setCornerRadius(dp(radius));value.setStroke(dp(1),border);return value;}
    private RippleDrawable tap(int color,int radius,int border){return new RippleDrawable(ColorStateList.valueOf(0x488b5cf6),fill(color,radius,border),null);}
    private View actionRow(String icon,String title,String subtitle,Runnable action) {
        LinearLayout row=row();
        row.setMinimumHeight(dp(54));row.setPadding(dp(9),dp(6),dp(10),dp(6));
        row.setBackground(tap(SURFACE,12,LINE));row.setFocusable(true);
        row.setContentDescription(subtitle==null?title:title+", "+subtitle);
        row.setOnClickListener(v->action.run());
        TextView glyph=heading(icon,19,ACCENT);glyph.setGravity(Gravity.CENTER);glyph.setBackground(fill(0xff231936,8,LINE));
        row.addView(glyph,new LinearLayout.LayoutParams(dp(37),dp(37)));
        LinearLayout texts=column();texts.setPadding(dp(10),0,dp(6),0);
        TextView name=heading(title,15,TEXT);name.setMaxLines(2);name.setEllipsize(android.text.TextUtils.TruncateAt.END);texts.addView(name);
        if(subtitle!=null){TextView detail=label(subtitle,12,MUTED);detail.setMaxLines(1);detail.setEllipsize(android.text.TextUtils.TruncateAt.END);texts.addView(detail);}
        row.addView(texts,new LinearLayout.LayoutParams(0,-2,1));
        row.addView(label("›",20,ACCENT));
        return row;
    }
    private Button button(String text,String label,Runnable action){
        Button btn=new Button(this);btn.setText(text);btn.setTextSize(text.length()<3?21:13);btn.setAllCaps(false);btn.setTextColor(ACCENT);
        btn.setContentDescription(label);btn.setMinWidth(0);btn.setPadding(dp(5),0,dp(5),0);btn.setBackground(tap(SURFACE,11,LINE));btn.setOnClickListener(v->action.run());return btn;
    }
    private Button primary(String text,Runnable action){Button button=button(text,text,action);button.setBackground(tap(ACCENT,11,ACCENT));button.setTextColor(BACKGROUND);return button;}
    private EditText field(String hint,boolean secret){
        EditText input=new EditText(this);input.setHint(hint);input.setTextSize(15);input.setTextColor(TEXT);input.setHintTextColor(MUTED);
        input.setMinimumHeight(dp(48));input.setPadding(dp(13),dp(8),dp(13),dp(8));input.setBackground(fill(SURFACE,12,LINE));
        input.setInputType(InputType.TYPE_CLASS_TEXT|(secret?InputType.TYPE_TEXT_VARIATION_PASSWORD:InputType.TYPE_TEXT_VARIATION_URI));return input;
    }
}
