package com.google.android.gms.auth.api.identity;
public interface SignInClient {
  com.google.android.gms.tasks.Task<android.app.PendingIntent> getPhoneNumberHintIntent(GetPhoneNumberHintIntentRequest r);
  String getPhoneNumberFromIntent(android.content.Intent i) throws com.google.android.gms.common.api.ApiException;
}
