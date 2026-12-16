package app.voidbrowser.mobile;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import java.io.File;
import java.io.FileNotFoundException;

public final class UpdateProvider extends ContentProvider {
    static final Uri APK=Uri.parse("content://app.voidbrowser.mobile.update/verified.apk");
    static File file(android.content.Context ctx){return new File(ctx.getFilesDir(),"void-update.apk");}
    @Override public boolean onCreate(){return true;}
    @Override public String getType(Uri uri){return APK.equals(uri)?"application/vnd.android.package-archive":null;}
    @Override public ParcelFileDescriptor openFile(Uri uri,String mode)throws FileNotFoundException{
        if(!APK.equals(uri)||!"r".equals(mode))throw new FileNotFoundException();
        return ParcelFileDescriptor.open(file(getContext()),ParcelFileDescriptor.MODE_READ_ONLY);
    }
    @Override public Cursor query(Uri uri,String[] columns,String selection,String[] args,String order){
        if(!APK.equals(uri))return null;
        MatrixCursor cursor=new MatrixCursor(new String[]{OpenableColumns.DISPLAY_NAME,OpenableColumns.SIZE});
        cursor.addRow(new Object[]{"VoidBrowser.apk",file(getContext()).length()});return cursor;
    }
    @Override public Uri insert(Uri uri,ContentValues value){throw new UnsupportedOperationException();}
    @Override public int update(Uri uri,ContentValues value,String selection,String[] args){throw new UnsupportedOperationException();}
    @Override public int delete(Uri uri,String selection,String[] args){throw new UnsupportedOperationException();}
}
