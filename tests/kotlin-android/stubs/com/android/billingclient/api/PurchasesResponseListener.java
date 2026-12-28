package com.android.billingclient.api;
// Sustituto mínimo para comprobar tipos (firmas de developer.android.com/reference, 9.2.1)
public interface PurchasesResponseListener { void onQueryPurchasesResponse(BillingResult r, java.util.List<Purchase> l); }
