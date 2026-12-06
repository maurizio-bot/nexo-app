package com.google.android.gms.auth.blockstore;
import com.google.android.gms.tasks.Task;
public interface BlockstoreClient {
    Task<Integer> storeBytes(StoreBytesData data);
    Task<RetrieveBytesResponse> retrieveBytes(RetrieveBytesRequest request);
    Task<Boolean> deleteBytes(DeleteBytesRequest request);
    Task<Boolean> isEndToEndEncryptionAvailable();
}
