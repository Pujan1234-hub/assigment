package com.pjbuilts.floodsafehomelab;
import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import java.nio.ByteBuffer;
final class HomeStore {
 private static final String ALIAS="pjbuilts_home_lab_v1",ENTRY="encrypted_home";
 private final SharedPreferences prefs;
 HomeStore(Context c){prefs=c.getSharedPreferences("private_home",Context.MODE_PRIVATE);}
 private KeyStore ks() throws Exception {KeyStore k=KeyStore.getInstance("AndroidKeyStore");k.load(null);return k;}
 private SecretKey key(boolean create)throws Exception{
 KeyStore k=ks();if(k.containsAlias(ALIAS))return (SecretKey)k.getKey(ALIAS,null);
 if(!create)throw new IllegalStateException("Missing key");
 KeyGenerator g=KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES,"AndroidKeyStore");
 g.init(new KeyGenParameterSpec.Builder(ALIAS,KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT).setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).setKeySize(256).setRandomizedEncryptionRequired(true).build());return g.generateKey();}
 void save(double lat,double lon,float acc,long time)throws Exception{
 Cipher c=Cipher.getInstance("AES/GCM/NoPadding");c.init(Cipher.ENCRYPT_MODE,key(true));byte[] iv=c.getIV();
 byte[] plain=ByteBuffer.allocate(28).putDouble(lat).putDouble(lon).putFloat(acc).putLong(time).array();
 byte[] encrypted;try{encrypted=c.doFinal(plain);}finally{java.util.Arrays.fill(plain,(byte)0);}
 if(iv.length!=12)throw new IllegalStateException("Unexpected IV");
 byte[] record=ByteBuffer.allocate(iv.length+encrypted.length).put(iv).put(encrypted).array();
 if(!prefs.edit().putString(ENTRY,Base64.encodeToString(record,Base64.NO_WRAP)).commit())throw new IllegalStateException("Save failed");
 }
 long savedAt()throws Exception{
 String value=prefs.getString(ENTRY,null);if(value==null)return 0;
 byte[] record=Base64.decode(value,Base64.NO_WRAP);if(record.length!=56)throw new IllegalStateException("Invalid record");
 Cipher c=Cipher.getInstance("AES/GCM/NoPadding");c.init(Cipher.DECRYPT_MODE,key(false),new GCMParameterSpec(128,record,0,12));
 byte[] raw=c.doFinal(record,12,record.length-12);try{if(raw.length!=28)throw new IllegalStateException("Invalid data");ByteBuffer b=ByteBuffer.wrap(raw);double lat=b.getDouble(),lon=b.getDouble();float acc=b.getFloat();long t=b.getLong();if(!HomePolicy.acceptable(lat,lon,acc,0,true,true))throw new IllegalStateException("Invalid location");return t;}finally{java.util.Arrays.fill(raw,(byte)0);}
 }
 void remove()throws Exception{boolean cleared=prefs.edit().remove(ENTRY).commit();KeyStore k=ks();if(k.containsAlias(ALIAS))k.deleteEntry(ALIAS);if(!cleared)throw new IllegalStateException("Delete failed");}
}