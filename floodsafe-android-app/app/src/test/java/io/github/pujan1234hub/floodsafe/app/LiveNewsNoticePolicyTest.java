package io.github.pujan1234hub.floodsafe.app;
import org.json.JSONObject;
import org.json.JSONArray;
import org.junit.Test;
import java.time.Instant;
import static org.junit.Assert.*;

public class LiveNewsNoticePolicyTest {
 private static final long NOW=Instant.parse("2026-12-05T10:30:00Z").toEpochMilli();
 @Test public void staleNewsNeverReappears() throws Exception {
  JSONArray items=new JSONArray();
  items.put(new JSONObject().put("title","Old news").put("source","Radio Nepal").put("url","https://radionepalonline.com/old").put("published_at","2026-12-05T09:59:59Z"));
  items.put(new JSONObject().put("title","Recent news").put("source","Radio Nepal").put("url","https://radionepalonline.com/new").put("published_at","2026-12-05T10:25:00Z"));
  assertEquals(1,NewsFeedParser.parse(new JSONObject().put("items",items),NOW).size());
 }
 @Test public void unavailableIsNotEmptySuccess() throws Exception {
  JSONObject sources=new JSONObject().put("Radio Nepal",new JSONObject().put("ok",false));
  assertFalse(NewsFeedParser.hasAvailableSource(new JSONObject().put("items",new JSONArray()).put("sources",sources)));
  sources.put("Radio Nepal",new JSONObject().put("ok",true));
  assertTrue(NewsFeedParser.hasAvailableSource(new JSONObject().put("items",new JSONArray()).put("sources",sources)));
 }
 private JSONObject notice() throws Exception {
  return new JSONObject().put("id","synthetic-fixture").put("agency","DHM").put("status","in_effect")
      .put("sourceUrl","https://dhm.gov.np/bulletins").put("issuedAt","2026-12-05T10:00:00Z")
      .put("validFrom","2026-12-05T10:00:00Z").put("validUntil","2026-12-05T12:00:00Z");
 }
 @Test public void dhmNoticeMustHaveVerifiedValidity() throws Exception {
  assertTrue(GovernmentNotices.valid(notice(),NOW));
  assertFalse(GovernmentNotices.valid(notice().put("validUntil","2026-12-05T10:20:00Z"),NOW));
  assertFalse(GovernmentNotices.valid(notice().put("validUntil",""),NOW));
  assertFalse(GovernmentNotices.valid(notice().put("sourceUrl","https://fake.example/dhm.gov.np"),NOW));
  assertFalse(GovernmentNotices.valid(notice().put("sourceUrl","https://dhm.gov.np.evil.example"),NOW));
 }
 @Test public void sourceIssuerMustMatch() throws Exception {
  assertTrue(GovernmentNotices.officialSource("https://x.com/NMD_Weather/status/123","DHM"));
  assertFalse(GovernmentNotices.officialSource("https://x.com/NMD_Weather/status/123","NDRRMA"));
  assertFalse(GovernmentNotices.officialSource("https://x.com/NMD_Weather","DHM"));
 }
}
