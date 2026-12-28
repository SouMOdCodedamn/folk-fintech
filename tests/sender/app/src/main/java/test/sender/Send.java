package test.sender;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.net.Uri;
import android.os.Bundle;
import androidx.core.content.FileProvider;
import java.io.File;
import java.io.FileOutputStream;

/** Makes a small bill photo and shares it the way a chat app does: a private file, readable only by the app it is sent to. */
public class Send extends Activity {
    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        try {
            Bitmap b = Bitmap.createBitmap(600, 800, Bitmap.Config.ARGB_8888);
            Canvas c = new Canvas(b); c.drawColor(Color.WHITE);
            Paint p = new Paint(); p.setTextSize(64); c.drawText("Petrol  Rs 450", 60, 200, p);
            File f = new File(getFilesDir(), "IMG-WA0001.jpg");
            try (FileOutputStream o = new FileOutputStream(f)) { b.compress(Bitmap.CompressFormat.JPEG, 85, o); }
            Uri uri = FileProvider.getUriForFile(this, "test.sender.files", f);
            startActivity(new Intent(Intent.ACTION_SEND).setType("image/jpeg").setPackage("io.github.soumodcodedamn.folkfintech")
                .putExtra(Intent.EXTRA_STREAM, uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION));
        } catch (Exception e) { throw new RuntimeException(e); }
        finish();
    }
}
