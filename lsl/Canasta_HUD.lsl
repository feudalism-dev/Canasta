// Parlor — HUD Bootloader
// Put this script ONLY in the HUD object in the table inventory ("Parlor HUD").
// Table rezzes it on sit; this script Experience-temp-attaches, then loads MoAP.
// Compile: Mono + same Experience as the table. See Docs/SECOND_LIFE.md

integer USE_DEV = FALSE;
string WEB_URL_PROD = "https://feudalism-dev.github.io/Canasta/";
string WEB_URL_DEV = "https://feudalism-dev.github.io/Canasta/";
// Fallback if asset-rev.txt cannot be fetched. Prefer bumping public/asset-rev.txt on Pages deploys — no HUD reissue.
integer HUD_PAGE_ASSET_REV = 36;

integer HUD_FACE = 4;
integer HUD_MEDIA_PIXELS = 1024;
integer ATTACH_WAIT_SEC = 90;
integer ATTACH_HUD_POINT = 35;
float ATTACH_RETRY_SEC = 2.0;

integer gHsChan = 0;
integer gHsListen = 0;
integer gCmdListen = 0;
integer gTableListen = 0;

key gWearer = NULL_KEY;
key gTargetAvatar = NULL_KEY;
string gTableId = "";
integer gSeat = -1;
string gSlCap = "";
string gNameHint = "";
/** From CN_READY field 6 (canasta|rummy|trick). Empty until handshake. */
string gFamily = "";

integer gPendingAttach = FALSE;
integer gAttachWaitFrom = 0;
integer gPendingDetach = FALSE;
integer gMoapPending = FALSE;
integer gParked = FALSE;
integer gFromTableRez = FALSE;
integer gDetachTries = 0;
integer gResyncLeft = 0;
string gLastHomeUrl = "";
integer gHelloTicks = 0;
integer gPageRev = 0;
key gRevReq = NULL_KEY;

integer commandChannel(key av)
{
    return (integer)("0x" + llGetSubString((string)av, -8, -1)) * -1;
}

integer tableChannelFromId(string tableId)
{
    if (tableId == "") return 0;
    return (integer)("0x" + llGetSubString(tableId, 0, 7)) * -1;
}

string webBase()
{
    if (USE_DEV) return WEB_URL_DEV;
    return WEB_URL_PROD;
}

integer effectiveRev()
{
    if (gPageRev > 0) return gPageRev;
    return HUD_PAGE_ASSET_REV;
}

requestAssetRev()
{
    if (gRevReq != NULL_KEY) return;
    gRevReq = llHTTPRequest(webBase() + "asset-rev.txt", [HTTP_METHOD, "GET"], "");
}

integer clearListens()
{
    if (gHsListen)
    {
        llListenRemove(gHsListen);
        gHsListen = 0;
    }
    if (gCmdListen)
    {
        llListenRemove(gCmdListen);
        gCmdListen = 0;
    }
    if (gTableListen)
    {
        llListenRemove(gTableListen);
        gTableListen = 0;
    }
    return TRUE;
}

integer dropHsListen()
{
    if (gHsListen)
    {
        llListenRemove(gHsListen);
        gHsListen = 0;
    }
    return TRUE;
}

integer sayHello()
{
    if (gWearer == NULL_KEY) return FALSE;
    if (gTableId == "") return FALSE;
    integer ch = tableChannelFromId(gTableId);
    if (ch == 0) return FALSE;
    llRegionSay(ch, "CN_HELLO|" + (string)gWearer);
    return TRUE;
}

string sessionHome(integer parked, string client)
{
    string home = webBase()
        + "?tableId=" + gTableId
        + "&seat=" + (string)gSeat
        + "&uid=" + (string)gWearer
        + "&rev=" + (string)effectiveRev();
    if (gNameHint != "") home += "&name=" + llEscapeURL(gNameHint);
    home += "&sl_cap=" + llEscapeURL(gSlCap);
    if (gFamily != "") home += "&family=" + llEscapeURL(gFamily);
    if (parked)
    {
        home += "&parked=1";
    }
    else if (client != "")
    {
        home += "&client=" + client;
    }
    return home;
}

string standalonePlayUrl()
{
    string home = webBase()
        + "?client=web"
        + "&rev=" + (string)effectiveRev();
    if (gNameHint != "") home += "&name=" + llEscapeURL(gNameHint);
    if (gFamily != "") home += "&family=" + llEscapeURL(gFamily);
    return home;
}

integer applyMoap(integer force)
{
    if (gWearer == NULL_KEY) return FALSE;
    if (gTableId == "") return FALSE;

    string client = "hud";
    if (gParked) client = "";
    string home = sessionHome(gParked, client);

    list existing = llGetLinkMedia(LINK_THIS, HUD_FACE, [PRIM_MEDIA_CURRENT_URL]);
    string existingUrl = llList2String(existing, 0);
    integer hasMedia = FALSE;
    if (existingUrl != "") hasMedia = TRUE;
    integer firstPaint = FALSE;
    if (gLastHomeUrl == "") firstPaint = TRUE;
    integer sameHome = FALSE;
    if (home == gLastHomeUrl) sameHome = TRUE;

    // Do not ClearPrimMedia here — clear+set in one event often returns OK
    // while the HUD CEF never starts.
    if (!firstPaint && sameHome && hasMedia && !force) return FALSE;

    string cur = home + "&cb=" + (string)llGetUnixTime();
    llSetPrimMediaParams(HUD_FACE, [
        PRIM_MEDIA_AUTO_PLAY, TRUE,
        PRIM_MEDIA_CONTROLS, PRIM_MEDIA_CONTROLS_MINI,
        PRIM_MEDIA_CURRENT_URL, cur,
        PRIM_MEDIA_HOME_URL, home,
        PRIM_MEDIA_FIRST_CLICK_INTERACT, TRUE,
        PRIM_MEDIA_WIDTH_PIXELS, HUD_MEDIA_PIXELS,
        PRIM_MEDIA_HEIGHT_PIXELS, HUD_MEDIA_PIXELS,
        PRIM_MEDIA_WHITELIST_ENABLE, FALSE,
        PRIM_MEDIA_PERMS_CONTROL, PRIM_MEDIA_PERM_OWNER,
        PRIM_MEDIA_PERMS_INTERACT, PRIM_MEDIA_PERM_OWNER
    ]);
    gLastHomeUrl = home;
    return TRUE;
}

integer pollMediaHandoff()
{
    if (gLastHomeUrl == "") return FALSE;
    list existing = llGetLinkMedia(LINK_THIS, HUD_FACE, [PRIM_MEDIA_CURRENT_URL]);
    string cur = llList2String(existing, 0);
    if (cur == "") return FALSE;
    if (llSubStringIndex(cur, "action=browser") >= 0)
    {
        if (!gParked)
        {
            gParked = TRUE;
            string playUrl = standalonePlayUrl();
            llLoadURL(gWearer, "Play your table game in your web browser. Solo may continue in the browser; multiplayer still uses this table HUD.", playUrl);
            applyMoap(TRUE);
            llOwnerSay("Table HUD parked. Play in your browser, or Return to HUD from the parked screen.");
        }
        return TRUE;
    }
    if (llSubStringIndex(cur, "action=hud") >= 0)
    {
        if (gParked)
        {
            gParked = FALSE;
            applyMoap(TRUE);
            llOwnerSay("Parlor HUD restored.");
        }
        return TRUE;
    }
    return FALSE;
}

integer storeReadyFields(string msg)
{
    // CN_READY|tableId|seat|uid|slCap|displayName|family
    list p = llParseStringKeepNulls(msg, ["|"], []);
    if (llList2String(p, 0) != "CN_READY") return FALSE;
    string tableId = llList2String(p, 1);
    integer seat = (integer)llList2String(p, 2);
    key uid = (key)llList2String(p, 3);
    string cap = llList2String(p, 4);
    string nm = llList2String(p, 5);
    string fam = "";
    if (llGetListLength(p) > 6) fam = llToLower(llStringTrim(llList2String(p, 6), STRING_TRIM));

    integer dirty = FALSE;
    if (uid != NULL_KEY && uid != gTargetAvatar)
    {
        gTargetAvatar = uid;
        dirty = TRUE;
    }
    if (tableId != "" && tableId != gTableId)
    {
        gTableId = tableId;
        dirty = TRUE;
        if (gTableListen)
        {
            llListenRemove(gTableListen);
            gTableListen = 0;
        }
        integer tch = tableChannelFromId(gTableId);
        if (tch != 0) gTableListen = llListen(tch, "", NULL_KEY, "");
    }
    if (seat != gSeat)
    {
        gSeat = seat;
        dirty = TRUE;
    }
    if (cap != "" && cap != gSlCap)
    {
        gSlCap = cap;
        dirty = TRUE;
    }
    if (gNameHint == "" && nm != "") gNameHint = nm;
    // Allow empty family (hub game picker) so MoAP drops ?family=.
    if (llGetListLength(p) > 6 && fam != gFamily)
    {
        gFamily = fam;
        dirty = TRUE;
    }
    return dirty;
}

integer handleReadyWhileWorn(string msg)
{
    integer dirty = storeReadyFields(msg);
    if (gWearer == NULL_KEY) gWearer = llGetOwner();
    if (gTargetAvatar != NULL_KEY && gWearer != gTargetAvatar) return FALSE;
    if (gLastHomeUrl == "")
    {
        applyMoap(TRUE);
        return TRUE;
    }
    if (!gParked && dirty) applyMoap(TRUE);
    return TRUE;
}

integer beginAttachFromHandshake(string msg)
{
    storeReadyFields(msg);
    if (gTargetAvatar == NULL_KEY) return FALSE;

    if (llGetAttached() && llGetOwner() == gTargetAvatar)
    {
        gPendingAttach = FALSE;
        gWearer = gTargetAvatar;
        dropHsListen();
        applyMoap(TRUE);
        return TRUE;
    }

    if (gPendingAttach) return TRUE;

    gPendingAttach = TRUE;
    gAttachWaitFrom = llGetUnixTime();
    llSetTimerEvent(ATTACH_RETRY_SEC);
    llRequestExperiencePermissions(gTargetAvatar, "");
    return TRUE;
}

integer tryAttachNow()
{
    if (!gPendingAttach) return FALSE;
    if (llGetAttached()) return TRUE;
    if (gTargetAvatar == NULL_KEY) return FALSE;
    if (llGetPermissions() & PERMISSION_ATTACH)
    {
        llAttachToAvatarTemp(ATTACH_HUD_POINT);
        return TRUE;
    }
    llRequestExperiencePermissions(gTargetAvatar, "");
    return FALSE;
}

integer initiateDetach()
{
    if (gPendingDetach) return TRUE;
    gPendingDetach = TRUE;
    gPendingAttach = FALSE;
    gAttachWaitFrom = 0;
    gDetachTries = 0;
    llClearPrimMedia(HUD_FACE);
    if (!llGetAttached())
    {
        llDie();
        return TRUE;
    }
    llDetachFromAvatar();
    llRequestPermissions(llGetOwner(), PERMISSION_ATTACH);
    llRequestExperiencePermissions(llGetOwner(), "");
    llSetTimerEvent(0.5);
    return TRUE;
}

default
{
    state_entry()
    {
        if (llGetAttached())
        {
            gWearer = llGetOwner();
            gTargetAvatar = gWearer;
            gCmdListen = llListen(commandChannel(gWearer), "", NULL_KEY, "");
            gParked = FALSE;
            gMoapPending = TRUE;
            llSetTimerEvent(3.0);
            llOwnerSay("Parlor HUD: waiting for table handshake…");
        }
        else
        {
            llSetLinkAlpha(LINK_SET, 0.0, ALL_SIDES);
        }
    }

    on_rez(integer startParam)
    {
        if (startParam == 0)
        {
            llSetPrimitiveParams([PRIM_TEMP_ON_REZ, FALSE]);
            if (!llGetAttached()) llResetScript();
            return;
        }
        clearListens();
        gHsChan = startParam;
        gPendingAttach = FALSE;
        gAttachWaitFrom = 0;
        gPendingDetach = FALSE;
        gFromTableRez = TRUE;
        gDetachTries = 0;
        gTableId = "";
        gSeat = -1;
        gSlCap = "";
        gNameHint = "";
        gTargetAvatar = NULL_KEY;
        gLastHomeUrl = "";
        gHelloTicks = 0;
        gResyncLeft = 0;
        gParked = FALSE;
        gMoapPending = FALSE;
        gWearer = NULL_KEY;
        gHsListen = llListen(gHsChan, "", NULL_KEY, "");
        llSetPrimitiveParams([PRIM_TEMP_ON_REZ, TRUE]);
        llSetLinkAlpha(LINK_SET, 1.0, ALL_SIDES);
        llSetTimerEvent((float)ATTACH_WAIT_SEC);
    }

    listen(integer channel, string name, key id, string msg)
    {
        if (llGetSubString(msg, 0, 8) == "CN_DETACH")
        {
            list p = llParseStringKeepNulls(msg, ["|"], []);
            string tid = llList2String(p, 1);
            string who = llList2String(p, 2);
            if (tid != "" && gTableId != "" && tid != gTableId) return;
            if (who != "")
            {
                key target = (key)who;
                if (target != NULL_KEY)
                {
                    if (target != gWearer && target != gTargetAvatar && target != llGetOwner()) return;
                }
            }
            llOwnerSay("Left the table.");
            initiateDetach();
            return;
        }

        // Hub table: CN_FAMILY|tableId|family  (family may be empty = picker)
        if (llGetSubString(msg, 0, 9) == "CN_FAMILY|")
        {
            list fp = llParseStringKeepNulls(msg, ["|"], []);
            string tid = llList2String(fp, 1);
            if (gTableId != "" && tid != "" && tid != gTableId) return;
            string fam = "";
            if (llGetListLength(fp) > 2) fam = llToLower(llStringTrim(llList2String(fp, 2), STRING_TRIM));
            if (fam != gFamily)
            {
                gFamily = fam;
                if (llGetAttached()) applyMoap(TRUE);
            }
            return;
        }

        if (llGetSubString(msg, 0, 7) != "CN_READY") return;

        if (gHsListen && channel == gHsChan)
        {
            beginAttachFromHandshake(msg);
            return;
        }

        if (llGetAttached()) handleReadyWhileWorn(msg);
    }

    experience_permissions(key avId)
    {
        if (gPendingDetach)
        {
            llDetachFromAvatar();
            gPendingDetach = FALSE;
            return;
        }
        if (!gPendingAttach) return;
        if (avId != gTargetAvatar) return;
        llAttachToAvatarTemp(ATTACH_HUD_POINT);
    }

    experience_permissions_denied(key avId, integer reason)
    {
        if (gPendingDetach)
        {
            llRequestPermissions(llGetOwner(), PERMISSION_ATTACH);
            return;
        }
        if (!gPendingAttach) return;
        llRegionSayTo(avId, 0, "Parlor HUD auto-attach failed. Please accept attachment permissions.");
        llRequestPermissions(avId, PERMISSION_ATTACH);
    }

    run_time_permissions(integer perm)
    {
        if (gPendingDetach)
        {
            if (perm & PERMISSION_ATTACH) llDetachFromAvatar();
            gPendingDetach = FALSE;
            return;
        }
        if (!gPendingAttach) return;
        if (perm & PERMISSION_ATTACH)
        {
            llAttachToAvatarTemp(ATTACH_HUD_POINT);
        }
        else
        {
            llRegionSayTo(gTargetAvatar, 0, "Parlor HUD permission denied — stand and sit again.");
            llDie();
        }
    }

    attach(key id)
    {
        if (id == NULL_KEY)
        {
            clearListens();
            gWearer = NULL_KEY;
            gPendingAttach = FALSE;
            gAttachWaitFrom = 0;
            gPendingDetach = FALSE;
            if (gFromTableRez) llDie();
            return;
        }

        gPendingAttach = FALSE;
        gAttachWaitFrom = 0;
        if (gTargetAvatar == NULL_KEY) gTargetAvatar = id;
        if (gTargetAvatar != NULL_KEY && id != gTargetAvatar)
        {
            llOwnerSay("Parlor HUD: wrong wearer — removing.");
            llDie();
            return;
        }

        gWearer = id;
        llSetLinkAlpha(LINK_SET, 1.0, ALL_SIDES);
        gLastHomeUrl = "";
        gParked = FALSE;
        if (gCmdListen) llListenRemove(gCmdListen);
        gCmdListen = llListen(commandChannel(gWearer), "", NULL_KEY, "");
        dropHsListen();
        gHelloTicks = 0;
        gMoapPending = TRUE;
        gResyncLeft = 1;
        llSetTimerEvent(0.5);
        llOwnerSay("Parlor HUD attached — click Enter Table when ready.");
        if (gTableId != "") sayHello();
    }

    timer()
    {
        if (gPendingDetach)
        {
            gDetachTries++;
            if (!llGetAttached())
            {
                llDie();
                return;
            }
            llDetachFromAvatar();
            if (gFromTableRez && gDetachTries >= 3)
            {
                llDie();
            }
            if (gDetachTries >= 8)
            {
                llSetTimerEvent(0.0);
            }
            return;
        }

        if (gPendingAttach && llGetAttached() == 0)
        {
            if (gAttachWaitFrom <= 0) gAttachWaitFrom = llGetUnixTime();
            if (llGetUnixTime() - gAttachWaitFrom < ATTACH_WAIT_SEC)
            {
                tryAttachNow();
                llSetTimerEvent(ATTACH_RETRY_SEC);
                return;
            }
            llRegionSayTo(gTargetAvatar, 0, "Parlor HUD attach timed out. Stand and sit again.");
            llDie();
            return;
        }

        if (gWearer == NULL_KEY || !llGetAttached())
        {
            llSetTimerEvent(0.0);
            return;
        }

        if (gSlCap == "" && gTableId != "")
        {
            if (gHelloTicks < 8)
            {
                gHelloTicks++;
                sayHello();
            }
            llSetTimerEvent(4.0);
        }
        else if (gLastHomeUrl == "")
        {
            if (gTableId != "") sayHello();
            llSetTimerEvent(2.0);
        }
        else if (gHelloTicks < 3)
        {
            gHelloTicks++;
            sayHello();
            llSetTimerEvent(3.0);
        }
        else
        {
            llSetTimerEvent(4.0);
            requestAssetRev();
        }

        if (gMoapPending && gTableId != "")
        {
            gMoapPending = FALSE;
            requestAssetRev();
            applyMoap(TRUE);
            gResyncLeft = 1;
        }
        else if (gResyncLeft > 0 && gTableId != "")
        {
            gResyncLeft = 0;
            requestAssetRev();
            applyMoap(TRUE);
        }
        pollMediaHandoff();
        if (gParked) llSetTimerEvent(3.0);
    }

    http_response(key id, integer status, list meta, string body)
    {
        if (id != gRevReq) return;
        gRevReq = NULL_KEY;
        if (status == 200)
        {
            integer r = (integer)llStringTrim(body, STRING_TRIM);
            if (r > 0 && r != gPageRev)
            {
                gPageRev = r;
                if (gWearer != NULL_KEY && gTableId != "") applyMoap(TRUE);
            }
            else if (r > 0) gPageRev = r;
        }
    }

    changed(integer change)
    {
        if (change & (CHANGED_REGION | CHANGED_TELEPORT))
        {
            llClearPrimMedia(HUD_FACE);
            llOwnerSay("Region change — Parlor HUD detaching.");
            initiateDetach();
        }
    }
}
