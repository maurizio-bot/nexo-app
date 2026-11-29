package com.android.installreferrer.api;
// Sustituto mínimo (solo firmas) de la biblioteca Install Referrer de Play, para la comprobación de tipos.
public abstract class InstallReferrerClient {
    public static final class InstallReferrerResponse { public static final int OK = 0; public static final int FEATURE_NOT_SUPPORTED = 2; }
    public static final class Builder { public InstallReferrerClient build() { return null; } }
    public static Builder newBuilder(android.content.Context c) { return new Builder(); }
    public abstract void startConnection(InstallReferrerStateListener l);
    public abstract void endConnection();
    public abstract ReferrerDetails getInstallReferrer();
}
