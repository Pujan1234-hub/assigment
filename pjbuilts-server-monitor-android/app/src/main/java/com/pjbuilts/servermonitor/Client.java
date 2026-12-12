package com.pjbuilts.servermonitor;
import android.content.Context;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import java.security.KeyStore;
import javax.crypto.*;
import javax.crypto.spec.GCMParameterSpec;
import java.net.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import org.json.*;
final class Client {
 static final String URL_STRING="https://monitor.pjbuilts.com/v1/status", ALIAS="pj_monitor_v1";
 static javax.crypto.SecretKey key() throws Exception {
  KeyStore k=KeyStore.getInstance("AndroidKeyStore");k.load(null);
  if(!k.containsAlias(ALIAS)){KeyGenerator g=KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES,"AndroidKeyStore");g.init(new KeyGenParameterSpec.Builder(ALIAS,KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT).setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());g.generateKey();}
  return (javax.crypto.SecretKey)k.getKey(ALIAS,null);
 }
 static void save(Context c,String t)throws Exception{Cipher x=Cipher.getInstance("AES/GCM/NoPadding");x.init(Cipher.ENCRYPT_MODE,key());c.getSharedPreferences("private",0).edit().putString("iv",Base64.encodeToString(x.getIV(),2)).putString("cipher",Base64.encodeToString(x.doFinal(t.getBytes(StandardCharsets.UTF_8)),2)).apply();}
 static String token(Context c){try{android.content.SharedPreferences p=c.getSharedPreferences("private",0);String s=p.getString("cipher","");if(s.isEmpty())return "";Cipher x=Cipher.getInstance("AES/GCM/NoPadding");x.init(Cipher.DECRYPT_MODE,key(),new GCMParameterSpec(128,Base64.decode(p.getString("iv",""),2)));return new String(x.doFinal(Base64.decode(s,2)),StandardCharsets.UTF_8);}catch(Exception e){return "";}}
 static void clear(Context c){c.getSharedPreferences("private",0).edit().clear().apply();}
 static JSONObject fetch(String token)throws Exception{
  HttpURLConnection c=(HttpURLConnection)new URL(URL_STRING).openConnection();
  try{c.setConnectTimeout(8000);c.setReadTimeout(8000);c.setInstanceFollowRedirects(false);c.setRequestProperty("Authorization","Bearer "+token);c.setRequestProperty("Accept","application/json");c.setUseCaches(false);int code=c.getResponseCode();if(code!=200)throw new IOException("HTTP "+code);try(InputStream in=c.getInputStream();ByteArrayOutputStream out=new ByteArrayOutputStream()){byte[] b=new byte[4096];int n;while((n=in.read(b))!=-1){out.write(b,0,n);if(out.size()>65536)throw new IOException("Response too large");}JSONObject j=new JSONObject(out.toString("UTF-8"));if(!j.optBoolean("ok")||j.optJSONArray("services")==null)throw new IOException("Invalid response");return j;}}finally{c.disconnect();}
 }
}
