package com.android.billingclient.api;
// Sustituto mínimo para comprobar tipos (firmas de developer.android.com/reference, 9.2.1)
public class Purchase { public int getPurchaseState() { return 0; } public String getPurchaseToken() { return null; }
  public @interface PurchaseState { int PURCHASED = 1; int PENDING = 2; } }
