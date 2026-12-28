package com.android.billingclient.api;
// Sustituto mínimo para comprobar tipos (firmas de developer.android.com/reference, 9.2.1)
public abstract class BillingClient {
  public @interface BillingResponseCode { int OK = 0; int USER_CANCELED = 1; int SERVICE_UNAVAILABLE = 2; int BILLING_UNAVAILABLE = 3; int ERROR = 6; int ITEM_NOT_OWNED = 8; int NETWORK_ERROR = 12; int SERVICE_DISCONNECTED = -1; int FEATURE_NOT_SUPPORTED = -2; }
  public @interface ProductType { String INAPP = "inapp"; }
  public static Builder newBuilder(android.content.Context c) { return null; }
  public abstract boolean isReady(); public abstract void endConnection(); public abstract void startConnection(BillingClientStateListener l);
  public abstract void consumeAsync(ConsumeParams p, ConsumeResponseListener l); public abstract void queryPurchasesAsync(QueryPurchasesParams p, PurchasesResponseListener l);
  public abstract void queryProductDetailsAsync(QueryProductDetailsParams p, ProductDetailsResponseListener l); public abstract BillingResult launchBillingFlow(android.app.Activity a, BillingFlowParams p);
  public static final class Builder { public Builder enablePendingPurchases(PendingPurchasesParams p) { return this; } public Builder enableAutoServiceReconnection() { return this; } public Builder setListener(PurchasesUpdatedListener l) { return this; } public BillingClient build() { return null; } }
}
