package androidx.media3.transformer;
public final class Transformer {
    public interface Listener {
        default void onCompleted(Composition c, ExportResult r) {}
        default void onError(Composition c, ExportResult r, ExportException e) {}
    }
    public static final class Builder {
        public Builder(android.content.Context c) {}
        public Builder setVideoMimeType(String m) { return this; }
        public Builder setAudioMimeType(String m) { return this; }
        public Builder setEncoderFactory(DefaultEncoderFactory f) { return this; }
        public Builder addListener(Listener l) { return this; }
        public Transformer build() { return null; }
    }
    public void start(EditedMediaItem i, String path) {}
    public void cancel() {}
}
