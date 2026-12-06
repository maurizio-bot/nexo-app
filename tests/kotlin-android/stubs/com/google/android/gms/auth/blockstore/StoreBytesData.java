package com.google.android.gms.auth.blockstore;
public class StoreBytesData {
    public static final class Builder {
        public Builder setBytes(byte[] bytes) { return this; }
        public Builder setKey(String key) { return this; }
        public Builder setShouldBackupToCloud(boolean v) { return this; }
        public StoreBytesData build() { return new StoreBytesData(); }
    }
}
