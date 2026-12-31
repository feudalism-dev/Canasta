// Parlor Hub — Experience entitlements and game choice.
// Drop in the SAME prim as Parlor_Table.lsl, Parlor_Lock.lsl, and Parlor_Http.lsl.
// Compile: Mono + the same Experience as Parlor_Http.
// Http used to do this work and ran out of Mono memory once a second player sat.
//
// Xp ↔ Http: XP_CMD = 92002
//   Http → Xp: SETFAM|cb|uid|family    REFRESH|cb
//   Xp → Http: XPDONE|cb|error         XPREF|
// Table → Xp:  HTTP_CMD 92001  ENTNEED|0 or ENTNEED|1
// Xp → Table:  HTTP_CMD 92001  FAMSET|family

integer HTTP_CMD = 92001;
integer XP_CMD = 92002;
integer DISPLAY_CMD_FAMILY = 91007;
integer ENT_STALE_SEC = 45;
integer ENT_IDLE_SEC = 3600;
string LSD_FAM = "cn.fam";
string LSD_ENT = "cn.ent";
string LSD_ENTO = "cn.ento";
string LSD_FREE = "cn.free";
string XP_PREFIX = "cn.ent.";
string XP_FREE = "cn.free";
string FREE_FAMILIES = "rowshambo";

string gEnt = "";
string gFree = "";
integer gEntFetchedAt = 0;
integer gEntReady = FALSE;
integer gXpWarned = FALSE;
key gEntReq = NULL_KEY;
integer gReadingFree = FALSE;

key gPendHttp = NULL_KEY;
string gPendCb = "";
string gPendOp = "";
string gPendFam = "";

integer tableChannel()
{
    return (integer)("0x" + llGetSubString((string)llGetKey(), 0, 7)) * -1;
}

string packedBody(string packed)
{
    if (llGetSubString(packed, 0, 1) == "v1")
    {
        if (llStringLength(packed) > 3) return llGetSubString(packed, 3, -1);
        return "";
    }
    return packed;
}

string freeFamilies()
{
    if (gFree == "") return FREE_FAMILIES;
    return FREE_FAMILIES + "," + gFree;
}

string normFamily(string raw)
{
    raw = llToLower(llStringTrim(raw, STRING_TRIM));
    if (raw == "phase_it" || raw == "phase-it") return "phaseit";
    if (raw == "yahtzee") return "yotsy";
    if (raw == "rsb" || raw == "row-sham-bo" || raw == "row_sham_bo") return "rowshambo";
    if (raw == "code-master" || raw == "code_master" || raw == "mastermind" || raw == "cm") return "codemaster";
    if (raw == "hit-stay" || raw == "hit_stay" || raw == "hitandstay" || raw == "hs") return "hitstay";
    if (raw == "" || llStringLength(raw) > 24) return "";
    string ok = "abcdefghijklmnopqrstuvwxyz0123456789_";
    integer i;
    integer n = llStringLength(raw);
    for (i = 0; i < n; i++)
    {
        if (llSubStringIndex(ok, llGetSubString(raw, i, i)) < 0) return "";
    }
    return raw;
}

integer familyOwned(string fam)
{
    if (fam == "") return FALSE;
    list parts = llParseString2List(freeFamilies() + "," + gEnt, [","], []);
    integer i;
    integer n = llGetListLength(parts);
    for (i = 0; i < n; i++)
    {
        if (llList2String(parts, i) == fam) return TRUE;
    }
    return FALSE;
}

integer hasExperience()
{
    return (llGetListLength(llGetExperienceDetails(NULL_KEY)) > 0);
}

tellHttp(string msg, key id)
{
    llMessageLinked(LINK_THIS, XP_CMD, msg, id);
}

broadcastFamily(string fam)
{
    llLinksetDataWrite(LSD_FAM, fam);
    llMessageLinked(LINK_SET, DISPLAY_CMD_FAMILY, fam, NULL_KEY);
    llRegionSay(tableChannel(), "CN_FAMILY|" + (string)llGetKey() + "|" + fam);
    llMessageLinked(LINK_THIS, HTTP_CMD, "FAMSET|" + fam, NULL_KEY);
    tellHttp("XPREF|", NULL_KEY);
}

dropUntrustedEnt()
{
    gEnt = "";
    gEntReady = FALSE;
    gEntFetchedAt = 0;
    llLinksetDataWrite(LSD_ENT, "");
    llLinksetDataWrite(LSD_ENTO, "");
}

applyEntCache(string packed)
{
    gEnt = packedBody(packed);
    gEntReady = TRUE;
    llLinksetDataWrite(LSD_ENT, gEnt);
    llLinksetDataWrite(LSD_ENTO, (string)llGetOwner());
    gEntFetchedAt = llGetUnixTime();
    string fam = normFamily(llLinksetDataRead(LSD_FAM));
    if (fam != "" && !familyOwned(fam)) broadcastFamily("");
    else tellHttp("XPREF|", NULL_KEY);
}

clearOwnerEntitlements()
{
    gEnt = "";
    gFree = "";
    gEntReady = FALSE;
    gEntFetchedAt = 0;
    gEntReq = NULL_KEY;
    llLinksetDataWrite(LSD_ENT, "");
    llLinksetDataWrite(LSD_ENTO, "");
    llLinksetDataWrite(LSD_FREE, "");
    llLinksetDataWrite(LSD_FAM, "");
    llMessageLinked(LINK_SET, DISPLAY_CMD_FAMILY, "", NULL_KEY);
    llMessageLinked(LINK_THIS, HTTP_CMD, "FAMSET|", NULL_KEY);
}

requestEntitlements(integer force)
{
    integer now = llGetUnixTime();
    if (!force && gEntFetchedAt > 0 && (now - gEntFetchedAt) < ENT_STALE_SEC) return;
    if (gEntReq != NULL_KEY) return;
    if (!hasExperience())
    {
        dropUntrustedEnt();
        if (!gXpWarned)
        {
            gXpWarned = TRUE;
            llOwnerSay("Parlor XP: compile this script with the parlor Experience.");
        }
        gEntFetchedAt = llGetUnixTime();
        tellHttp("XPREF|", NULL_KEY);
        return;
    }
    gReadingFree = TRUE;
    gEntReq = llReadKeyValue(XP_FREE);
}

finishPend(string err)
{
    if (gPendHttp == NULL_KEY) return;
    tellHttp("XPDONE|" + gPendCb + "|" + err, gPendHttp);
    gPendHttp = NULL_KEY;
    gPendCb = "";
    gPendOp = "";
    gPendFam = "";
}

doSetFamily()
{
    if (gPendFam == "" || gPendFam == "none" || gPendFam == "-")
    {
        broadcastFamily("");
        finishPend("");
        return;
    }
    string want = normFamily(gPendFam);
    if (want == "")
    {
        finishPend("bad family");
        return;
    }
    if (!gEntReady)
    {
        finishPend("not entitled");
        return;
    }
    if (!familyOwned(want))
    {
        finishPend("not entitled");
        return;
    }
    broadcastFamily(want);
    finishPend("");
}

default
{
    state_entry()
    {
        // Copied tables keep the previous linkset list. Do not unlock from it.
        dropUntrustedEnt();
        gFree = "";
        llLinksetDataWrite(LSD_FREE, "");
        requestEntitlements(TRUE);
        llSetTimerEvent(60.0);
        llSleep(0.1);
        llOwnerSay("Parlor XP ready. Free=" + (string)llGetFreeMemory());
    }

    on_rez(integer p)
    {
        llResetScript();
    }

    changed(integer change)
    {
        if (change & CHANGED_REGION_START)
        {
            gEntReq = NULL_KEY;
            requestEntitlements(TRUE);
        }
        if (change & CHANGED_OWNER)
        {
            clearOwnerEntitlements();
            llOwnerSay("Parlor: owner changed — reloading registrations for new owner.");
            llResetScript();
        }
    }

    link_message(integer sender, integer num, string str, key id)
    {
        if (num == HTTP_CMD && llGetSubString(str, 0, 7) == "ENTNEED|")
        {
            integer force = TRUE;
            if (llGetSubString(str, 8, -1) == "0") force = FALSE;
            requestEntitlements(force);
            return;
        }
        if (num != XP_CMD) return;
        if (llGetSubString(str, 0, 6) == "SETFAM|")
        {
            list p = llParseStringKeepNulls(str, ["|"], []);
            if (gPendHttp != NULL_KEY)
            {
                tellHttp("XPDONE|" + llList2String(p, 1) + "|busy", id);
                return;
            }
            gPendHttp = id;
            gPendCb = llList2String(p, 1);
            gPendOp = "setfam";
            gPendFam = llList2String(p, 3);
            if (gEntReq != NULL_KEY) return;
            doSetFamily();
            return;
        }
        if (llGetSubString(str, 0, 7) == "REFRESH|")
        {
            if (gPendHttp != NULL_KEY)
            {
                tellHttp("XPDONE|" + llGetSubString(str, 8, -1) + "|busy", id);
                return;
            }
            gPendHttp = id;
            gPendCb = llGetSubString(str, 8, -1);
            gPendOp = "refresh";
            requestEntitlements(TRUE);
            if (gEntReq == NULL_KEY) finishPend("");
        }
    }

    dataserver(key query, string data)
    {
        if (query != gEntReq) return;
        gEntReq = NULL_KEY;
        integer ok = FALSE;
        string rest = "";
        integer comma = llSubStringIndex(data, ",");
        if (comma < 0) ok = (integer)data;
        else
        {
            ok = (integer)llGetSubString(data, 0, comma - 1);
            rest = llGetSubString(data, comma + 1, -1);
        }
        if (gReadingFree)
        {
            integer known = ok;
            if (!ok && (integer)rest == XP_ERROR_KEY_NOT_FOUND)
            {
                rest = "";
                known = TRUE;
            }
            if (known)
            {
                gFree = packedBody(rest);
                llLinksetDataWrite(LSD_FREE, gFree);
            }
            gReadingFree = FALSE;
            gEntReq = llReadKeyValue(XP_PREFIX + (string)llGetOwner());
            return;
        }
        if (ok) applyEntCache(rest);
        else if ((integer)rest == XP_ERROR_KEY_NOT_FOUND) applyEntCache("");
        else
        {
            if (!gEntReady) dropUntrustedEnt();
            gEntFetchedAt = llGetUnixTime();
            tellHttp("XPREF|", NULL_KEY);
        }
        if (gPendOp == "setfam") doSetFamily();
        else if (gPendOp == "refresh") finishPend("");
    }

    timer()
    {
        if (gEntFetchedAt > 0 && (llGetUnixTime() - gEntFetchedAt) >= ENT_IDLE_SEC)
        {
            requestEntitlements(TRUE);
        }
    }
}
