package com.pjbuilts.floodsafehomelab;
final class HomePolicy {
 static final long MAX_AGE_NS=120_000_000_000L, CONSENT_MS=90L*24*60*60*1000;
 static boolean acceptable(double lat,double lon,float accuracy,long ageNs,boolean consent,boolean gps){
 return consent&&gps&&Double.isFinite(lat)&&Double.isFinite(lon)&&Math.abs(lat)<=90&&Math.abs(lon)<=180&&Float.isFinite(accuracy)&&accuracy>=0&&accuracy<=100&&ageNs>=0&&ageNs<=MAX_AGE_NS;
 }
 static boolean expired(long saved,long now){return saved<=0||now<saved||now-saved>CONSENT_MS;}
}