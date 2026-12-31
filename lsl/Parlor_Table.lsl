// Parlor Hub — table controller (roster / HUD / locks).
// Pair with Parlor_Http.lsl — Http builds status JSON + entitlements (Table stays lean).
// Status wire: STATUS| / RESP| use compact ST pipe (not JSON) to avoid stack-heap on Table.
// Compile: Mono (no Experience). See Docs/PLAN_PARLOR_HUB.md

integer AVSITTER_STAND = 90065;
integer AVSITTER_SITTER = 90070;

string HUD_OBJECT_NAME = "Canasta HUD";

integer DISPLAY_CMD_EVENT = 91001;
integer DISPLAY_CMD_START = 91002;
integer DISPLAY_CMD_RESET = 91003;
integer DISPLAY_RSP_RESET_DONE = 91004;
integer DISPLAY_CMD_CAP = 91005;
integer DISPLAY_CMD_NEED_CAP = 91006;
integer DISPLAY_CMD_MEDIA = 91008;
integer HTTP_CMD = 92001;

string LSD_FAM = "cn.fam";

integer MAX_SEATS = 4;
float STAND_GRACE_SEC = 60.0;
integer RESET_TIMEOUT_SEC = 6;

list gSeatAv = [];
list gHudObj = [];
list gSeatName = [];
list gActive = [];

integer MODE_IDLE = 0;
integer MODE_SOLO = 1;
integer MODE_LOBBY = 2;
integer MODE_MATCH = 3;
integer MODE_RESETTING = 4;
integer gMode = 0;
key gSoloUid = NULL_KEY;
key gHostUid = NULL_KEY;
string gRoomCode = "";
list gJoined = [];

key gPendingHttp = NULL_KEY;
string gPendingCb = "";
string gPendingAction = "";
key gPendingUid = NULL_KEY;
integer gResetDeadline = 0;
integer gPendingPlayers = 1;

// stride: av, seat, until
list gGrace = [];

string gCapUrl = "";

list gRezQueue = [];
list gHudReadyQueue = [];

/** Selected family from Http/LSD (empty = game picker). */
string gFamily = "";

integer tableChannel()
{
    return (integer)("0x" + llGetSubString((string)llGetKey(), 0, 7)) * -1;
}

integer commandChannel(key av)
{
    return (integer)("0x" + llGetSubString((string)av, -8, -1)) * -1;
}

integer initSeats()
{
    gSeatAv = [NULL_KEY, NULL_KEY, NULL_KEY, NULL_KEY];
    gSeatName = ["", "", "", ""];
    gActive = [FALSE, FALSE, FALSE, FALSE];
    gHudObj = [NULL_KEY, NULL_KEY, NULL_KEY, NULL_KEY];
    return TRUE;
}

integer seatOf(key av)
{
    integer i;
    for (i = 0; i < MAX_SEATS; i++)
    {
        if (llList2Key(gSeatAv, i) == av) return i;
    }
    return -1;
}

integer seatedCount()
{
    integer n = 0;
    integer i;
    for (i = 0; i < MAX_SEATS; i++)
    {
        if (llList2Key(gSeatAv, i) != NULL_KEY) n++;
    }
    return n;
}

integer activeCount()
{
    integer n = 0;
    integer i;
    for (i = 0; i < MAX_SEATS; i++)
    {
        if (llList2Integer(gActive, i) && llList2Key(gSeatAv, i) != NULL_KEY) n++;
    }
    return n;
}

integer isJoined(key av)
{
    return llListFindList(gJoined, [av]) >= 0;
}

integer clearGraceFor(key av)
{
    integer idx = llListFindList(gGrace, [av]);
    if (idx < 0) return FALSE;
    if (idx % 3) return FALSE;
    gGrace = llDeleteSubList(gGrace, idx, idx + 2);
    return TRUE;
}

string scrubPipe(string s)
{
    // One pass. Three parse/dump copies were a stack-heap risk with only ~4 KB free.
    integer i;
    integer n = llStringLength(s);
    string o = "";
    for (i = 0; i < n; i++)
    {
        string ch = llGetSubString(s, i, i);
        if (ch == "|" || ch == "^" || ch == "~") o += " ";
        else o += ch;
    }
    return o;
}

// Compact status for Http → JSON (avoids large string work on this script's heap).
// ok|mode|active|seated|room|host|solo|seat~uid~a~j~name^…|uid~seat~until~name^…|err
string statusPipe(integer ok, string err)
{
    string mode = "idle";
    if (gMode == MODE_SOLO) mode = "solo";
    else if (gMode == MODE_LOBBY) mode = "lobby";
    else if (gMode == MODE_MATCH) mode = "match";
    else if (gMode == MODE_RESETTING) mode = "resetting";
    string rost = "";
    integer i;
    for (i = 0; i < MAX_SEATS; i++)
    {
        key av = llList2Key(gSeatAv, i);
        if (av == NULL_KEY) jump rnext;
        if (rost != "") rost += "^";
        rost += (string)i + "~" + (string)av
            + "~" + (string)llList2Integer(gActive, i)
            + "~" + (string)isJoined(av)
            + "~" + scrubPipe(llList2String(gSeatName, i));
        @rnext;
    }
    string gr = "";
    for (i = 0; i < llGetListLength(gGrace); i += 3)
    {
        if (gr != "") gr += "^";
        integer seat = llList2Integer(gGrace, i + 1);
        string nm = "";
        if (seat >= 0 && seat < MAX_SEATS) nm = scrubPipe(llList2String(gSeatName, seat));
        gr += (string)llList2Key(gGrace, i) + "~" + (string)seat
            + "~" + (string)llList2Integer(gGrace, i + 2) + "~" + nm;
    }
    return (string)ok + "|" + mode
        + "|" + (string)activeCount()
        + "|" + (string)seatedCount()
        + "|" + scrubPipe(gRoomCode)
        + "|" + (string)gHostUid
        + "|" + (string)gSoloUid
        + "|" + rost
        + "|" + gr
        + "|" + scrubPipe(err);
}

pushStatus()
{
    llMessageLinked(LINK_THIS, HTTP_CMD, "STATUS|" + statusPipe(TRUE, ""), NULL_KEY);
}

httpResp(key httpId, string cb, string pipe)
{
    if (httpId == NULL_KEY) return;
    llMessageLinked(LINK_THIS, HTTP_CMD, "RESP|" + cb + "|" + pipe, httpId);
}

failReq(key httpId, string cb, string err)
{
    httpResp(httpId, cb, statusPipe(FALSE, err));
}

okReq(key httpId, string cb)
{
    httpResp(httpId, cb, statusPipe(TRUE, ""));
}

clearBoardStore()
{
    llMessageLinked(LINK_THIS, HTTP_CMD, "BCLR|", NULL_KEY);
}

sendDisplayCap()
{
    if (gCapUrl == "") return;
    llMessageLinked(LINK_SET, DISPLAY_CMD_CAP, gCapUrl, NULL_KEY);
}

/** Table-top MoAP on while anyone is seated; off when empty (default texture). */
setDisplayMedia(integer on)
{
    if (on) llMessageLinked(LINK_SET, DISPLAY_CMD_MEDIA, "1", NULL_KEY);
    else llMessageLinked(LINK_SET, DISPLAY_CMD_MEDIA, "0", NULL_KEY);
}

integer othersSeated(integer exceptSeat)
{
    integer n = 0;
    integer i;
    for (i = 0; i < MAX_SEATS; i++)
    {
        if (i != exceptSeat)
        {
            if (llList2Key(gSeatAv, i) != NULL_KEY) n++;
        }
    }
    return n;
}

clearPendingHttp()
{
    gPendingHttp = NULL_KEY;
    gPendingCb = "";
    gPendingAction = "";
    gPendingUid = NULL_KEY;
    gResetDeadline = 0;
}

integer beginTrackReset(integer clearLock)
{
    if (clearLock)
    {
        gSoloUid = NULL_KEY;
        gHostUid = NULL_KEY;
        gRoomCode = "";
        gJoined = [];
        llMessageLinked(LINK_THIS, HTTP_CMD, "BCLEAR|", NULL_KEY);
    }
    gMode = MODE_RESETTING;
    gResetDeadline = llGetUnixTime() + RESET_TIMEOUT_SEC;
    clearBoardStore();
    llMessageLinked(LINK_SET, DISPLAY_CMD_RESET, "", NULL_KEY);
    pushStatus();
    return TRUE;
}

integer stashPending(key httpId, string cb, string action, key uid)
{
    gPendingHttp = httpId;
    gPendingCb = cb;
    gPendingAction = action;
    gPendingUid = uid;
    return TRUE;
}

string mintRoomCode()
{
    string alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    string s = "";
    integer i;
    for (i = 0; i < 5; i++)
    {
        integer r = (integer)llFrand(llStringLength(alphabet));
        s += llGetSubString(alphabet, r, r);
    }
    return s;
}

integer sendHudDetach(key av, integer seat)
{
    string msg = "CN_DETACH|" + (string)llGetKey() + "|" + (string)av;
    if (av != NULL_KEY)
    {
        llRegionSayTo(av, commandChannel(av), msg);
        llRegionSay(tableChannel(), msg);
    }
    if (seat >= 0 && seat < MAX_SEATS)
    {
        key hud = llList2Key(gHudObj, seat);
        if (hud != NULL_KEY)
        {
            integer ch = 0;
            if (av != NULL_KEY) ch = commandChannel(av);
            llRegionSayTo(hud, ch, msg);
            gHudObj = llListReplaceList(gHudObj, [NULL_KEY], seat, seat);
        }
    }
    return TRUE;
}

string sendReady(key av, integer seat)
{
    if (av == NULL_KEY || seat < 0 || seat >= MAX_SEATS) return "";
    string nm = llDumpList2String(llParseStringKeepNulls(llList2String(gSeatName, seat), ["|"], []), " ");
    string msg = "CN_READY|" + (string)llGetKey() + "|" + (string)seat + "|"
        + (string)av + "|" + gCapUrl + "|" + nm + "|" + gFamily;
    llRegionSayTo(av, commandChannel(av), msg);
    return msg;
}

integer rezHudFor(key av, integer seat)
{
    if (av == NULL_KEY || seat < 0 || seat >= MAX_SEATS) return FALSE;
    if (llGetInventoryType(HUD_OBJECT_NAME) != INVENTORY_OBJECT)
    {
        llRegionSayTo(av, 0, "Canasta: HUD object missing from table inventory.");
        llOwnerSay("CRITICAL: Put \"" + HUD_OBJECT_NAME + "\" in the table inventory.");
        return FALSE;
    }
    integer ch = commandChannel(av);
    llRezObject(HUD_OBJECT_NAME, llGetPos() + <0.0, 0.0, 1.5>, ZERO_VECTOR, ZERO_ROTATION, ch);
    gRezQueue += [ch, av, seat];
    return TRUE;
}

integer pumpHudReadyQueue()
{
    while (llGetListLength(gHudReadyQueue) >= 3)
    {
        key hudId = llList2Key(gHudReadyQueue, 0);
        integer ch = llList2Integer(gHudReadyQueue, 1);
        string msg = llList2String(gHudReadyQueue, 2);
        gHudReadyQueue = llDeleteSubList(gHudReadyQueue, 0, 2);
        llRegionSayTo(hudId, ch, msg);
    }
    return TRUE;
}

integer announceAllSeated()
{
    integer i;
    for (i = 0; i < MAX_SEATS; i++)
    {
        key av = llList2Key(gSeatAv, i);
        if (av != NULL_KEY) sendReady(av, i);
    }
    return TRUE;
}

integer releaseGameLock()
{
    if (gMode == MODE_IDLE || gMode == MODE_RESETTING)
    {
        gSoloUid = NULL_KEY;
        gHostUid = NULL_KEY;
        gRoomCode = "";
        gJoined = [];
        llMessageLinked(LINK_THIS, HTTP_CMD, "BCLEAR|", NULL_KEY);
        return TRUE;
    }
    beginTrackReset(TRUE);
    return TRUE;
}

integer forfeitAvatar(key av)
{
    integer seat = seatOf(av);
    if (seat >= 0)
    {
        gActive = llListReplaceList(gActive, [FALSE], seat, seat);
        llMessageLinked(LINK_THIS, HTTP_CMD, "BCLEAR|" + (string)seat, NULL_KEY);
    }
    integer j = llListFindList(gJoined, [av]);
    if (j >= 0) gJoined = llDeleteSubList(gJoined, j, j);
    if (gMode == MODE_SOLO && av == gSoloUid)
    {
        releaseGameLock();
        return TRUE;
    }
    if (gMode == MODE_LOBBY || gMode == MODE_MATCH)
    {
        if (av == gHostUid)
        {
            releaseGameLock();
            return TRUE;
        }
        if (gMode == MODE_MATCH && llGetListLength(gJoined) < 2) releaseGameLock();
    }
    pushStatus();
    return TRUE;
}

integer clearSeatRoster(integer seat)
{
    if (seat < 0 || seat >= MAX_SEATS) return FALSE;
    gSeatAv = llListReplaceList(gSeatAv, [NULL_KEY], seat, seat);
    gSeatName = llListReplaceList(gSeatName, [""], seat, seat);
    gActive = llListReplaceList(gActive, [FALSE], seat, seat);
    gHudObj = llListReplaceList(gHudObj, [NULL_KEY], seat, seat);
    return TRUE;
}

integer clearSeat(integer seat)
{
    if (seat < 0 || seat >= MAX_SEATS) return FALSE;
    key av = llList2Key(gSeatAv, seat);
    if (av != NULL_KEY)
    {
        sendHudDetach(av, seat);
        forfeitAvatar(av);
    }
    clearSeatRoster(seat);
    if (seatedCount() == 0) setDisplayMedia(FALSE);
    pushStatus();
    return TRUE;
}

integer onSit(key av, integer seat)
{
    if (seat < 0 || seat >= MAX_SEATS)
    {
        llRegionSayTo(av, 0, "Canasta: invalid seat.");
        return FALSE;
    }
    clearGraceFor(av);
    integer prev = seatOf(av);
    key old = llList2Key(gSeatAv, seat);
    if (prev == seat && old == av)
    {
        sendReady(av, seat);
        if (llList2Key(gHudObj, seat) == NULL_KEY) rezHudFor(av, seat);
        return TRUE;
    }
    if (prev >= 0 && prev != seat) clearSeat(prev);
    if (old != NULL_KEY && old != av) clearSeat(seat);
    string nm = llGetDisplayName(av);
    if (nm == "") nm = llKey2Name(av);
    gSeatAv = llListReplaceList(gSeatAv, [av], seat, seat);
    gSeatName = llListReplaceList(gSeatName, [nm], seat, seat);
    gActive = llListReplaceList(gActive, [FALSE], seat, seat);
    if (gCapUrl == "") llMessageLinked(LINK_THIS, HTTP_CMD, "NEEDCAP", NULL_KEY);
    // Force Experience re-read so a just-worn Register HUD is visible.
    if (gMode == MODE_IDLE) llMessageLinked(LINK_THIS, HTTP_CMD, "ENTNEED|1", NULL_KEY);
    rezHudFor(av, seat);
    llRegionSayTo(av, 0, "Parlor: HUD attaching…");
    setDisplayMedia(TRUE);
    pushStatus();
    return TRUE;
}

integer processGrace()
{
    integer now = llGetUnixTime();
    integer i = 0;
    while (i < llGetListLength(gGrace))
    {
        if (llList2Integer(gGrace, i + 2) <= now)
        {
            key av = llList2Key(gGrace, i);
            integer seat = llList2Integer(gGrace, i + 1);
            gGrace = llDeleteSubList(gGrace, i, i + 2);
            if (seatOf(av) == seat) clearSeat(seat);
        }
        else i += 3;
    }
    return TRUE;
}

string seatPipe(integer uids)
{
    string s = "";
    integer i;
    for (i = 0; i < MAX_SEATS; i++)
    {
        if (i) s += "|";
        key av = llList2Key(gSeatAv, i);
        if (uids)
        {
            if (av != NULL_KEY) s += (string)av;
        }
        else
        {
            string nm = scrubPipe(llList2String(gSeatName, i));
            if (nm == "" && av != NULL_KEY) nm = scrubPipe(llGetDisplayName(av));
            s += nm;
        }
    }
    return s;
}

string matchStartPayload()
{
    string s = "match";
    integer i;
    for (i = 0; i < MAX_SEATS; i++)
    {
        s += "|";
        key av = llList2Key(gSeatAv, i);
        if (av != NULL_KEY && llListFindList(gJoined, [av]) >= 0) s += (string)av;
    }
    return s + "|" + seatPipe(FALSE);
}

string soloStartPayload(key human, integer nPlayers)
{
    integer humanSeat = seatOf(human);
    if (humanSeat < 0) humanSeat = 0;
    if (nPlayers < 1) nPlayers = 1;
    if (nPlayers > MAX_SEATS) nPlayers = MAX_SEATS;
    return "solo|" + (string)nPlayers + "|" + (string)humanSeat + "|" + seatPipe(TRUE) + "|" + seatPipe(FALSE);
}

integer finishReset()
{
    string action = gPendingAction;
    key httpId = gPendingHttp;
    string cb = gPendingCb;
    key uid = gPendingUid;
    clearPendingHttp();
    if (action == "claim_solo")
    {
        gMode = MODE_SOLO;
        gSoloUid = uid;
        gHostUid = NULL_KEY;
        gRoomCode = "";
        gJoined = [uid];
        llMessageLinked(LINK_SET, DISPLAY_CMD_START, soloStartPayload(uid, gPendingPlayers), NULL_KEY);
        gPendingPlayers = 1;
        okReq(httpId, cb);
        return TRUE;
    }
    if (action == "create")
    {
        llMessageLinked(LINK_THIS, HTTP_CMD, "BCLEAR|", NULL_KEY);
        gMode = MODE_LOBBY;
        gHostUid = uid;
        gSoloUid = NULL_KEY;
        gRoomCode = mintRoomCode();
        gJoined = [uid];
        okReq(httpId, cb);
        return TRUE;
    }
    if (action == "start")
    {
        gMode = MODE_MATCH;
        llMessageLinked(LINK_SET, DISPLAY_CMD_START, matchStartPayload(), NULL_KEY);
        okReq(httpId, cb);
        return TRUE;
    }
    gMode = MODE_IDLE;
    gSoloUid = NULL_KEY;
    gHostUid = NULL_KEY;
    gRoomCode = "";
    gJoined = [];
    llMessageLinked(LINK_THIS, HTTP_CMD, "BCLEAR|", NULL_KEY);
    clearBoardStore();
    pushStatus();
    return TRUE;
}

integer takeNamesEvent(string payload)
{
    list bp = llParseStringKeepNulls(payload, ["|"], []);
    if (llList2String(bp, 0) != "NAMES") return FALSE;
    integer i;
    for (i = 0; i < MAX_SEATS; i++)
    {
        string nm = "";
        if (i + 1 < llGetListLength(bp)) nm = llStringTrim(llList2String(bp, i + 1), STRING_TRIM);
        if (nm != "") gSeatName = llListReplaceList(gSeatName, [nm], i, i);
    }
    return TRUE;
}

integer requireSeatedActive(key uid, integer seatHint)
{
    integer seat = seatOf(uid);
    if (seat < 0) return -1;
    if (seatHint >= 0 && seatHint != seat) return -2;
    if (!llList2Integer(gActive, seat)) return -3;
    return seat;
}

integer emitterOk(key uid)
{
    if (gMode == MODE_RESETTING) return FALSE;
    if (gMode == MODE_SOLO && uid == gSoloUid) return TRUE;
    if (gMode == MODE_MATCH && uid == gHostUid) return TRUE;
    return FALSE;
}

handleHttpReq(key httpId, string cb, string action, key uid, integer seatHint, string pname, integer nPlayers, string payload)
{
    if (action == "enter")
    {
        integer seat = seatOf(uid);
        if (seat < 0)
        {
            failReq(httpId, cb, "not seated");
            return;
        }
        if (pname != "") gSeatName = llListReplaceList(gSeatName, [pname], seat, seat);
        gActive = llListReplaceList(gActive, [TRUE], seat, seat);
        if (gMode == MODE_IDLE) llMessageLinked(LINK_THIS, HTTP_CMD, "ENTNEED|1", NULL_KEY);
        okReq(httpId, cb);
        return;
    }
    if (action == "leave")
    {
        forfeitAvatar(uid);
        okReq(httpId, cb);
        return;
    }
    if (action == "claim_solo")
    {
        if (requireSeatedActive(uid, seatHint) < 0)
        {
            failReq(httpId, cb, "must be seated and active");
            return;
        }
        if (gFamily == "")
        {
            failReq(httpId, cb, "pick a game first");
            return;
        }
        if (gMode == MODE_RESETTING)
        {
            failReq(httpId, cb, "table resetting");
            return;
        }
        if (gMode != MODE_IDLE)
        {
            failReq(httpId, cb, "table busy");
            return;
        }
        if (activeCount() > 1)
        {
            failReq(httpId, cb, "other players are active — use multiplayer");
            return;
        }
        if (nPlayers < 1) nPlayers = 1;
        if (nPlayers > MAX_SEATS) nPlayers = MAX_SEATS;
        gPendingPlayers = nPlayers;
        stashPending(httpId, cb, "claim_solo", uid);
        beginTrackReset(FALSE);
        return;
    }
    if (action == "end_game")
    {
        if (gMode == MODE_RESETTING)
        {
            failReq(httpId, cb, "table resetting");
            return;
        }
        if (gMode == MODE_SOLO && uid != gSoloUid)
        {
            failReq(httpId, cb, "not solo player");
            return;
        }
        if ((gMode == MODE_LOBBY || gMode == MODE_MATCH) && uid != gHostUid && !isJoined(uid))
        {
            forfeitAvatar(uid);
            okReq(httpId, cb);
            return;
        }
        if (gMode == MODE_LOBBY || gMode == MODE_MATCH)
        {
            if (uid == gHostUid) releaseGameLock();
            else forfeitAvatar(uid);
        }
        else releaseGameLock();
        okReq(httpId, cb);
        return;
    }
    if (action == "create")
    {
        if (requireSeatedActive(uid, seatHint) < 0)
        {
            failReq(httpId, cb, "must be seated and active");
            return;
        }
        if (gFamily == "")
        {
            failReq(httpId, cb, "pick a game first");
            return;
        }
        if (gMode == MODE_RESETTING)
        {
            failReq(httpId, cb, "table resetting");
            return;
        }
        if (gMode != MODE_IDLE)
        {
            failReq(httpId, cb, "table busy");
            return;
        }
        if (activeCount() < 2)
        {
            failReq(httpId, cb, "need 2+ active players");
            return;
        }
        stashPending(httpId, cb, "create", uid);
        beginTrackReset(FALSE);
        return;
    }
    if (action == "join")
    {
        if (requireSeatedActive(uid, seatHint) < 0)
        {
            failReq(httpId, cb, "must be seated and active");
            return;
        }
        if (gMode != MODE_LOBBY)
        {
            failReq(httpId, cb, "no open lobby");
            return;
        }
        if (!isJoined(uid))
        {
            if (llGetListLength(gJoined) >= MAX_SEATS)
            {
                failReq(httpId, cb, "lobby full");
                return;
            }
            gJoined += [uid];
        }
        okReq(httpId, cb);
        return;
    }
    if (action == "start")
    {
        if (gMode == MODE_RESETTING)
        {
            failReq(httpId, cb, "table resetting");
            return;
        }
        if (uid != gHostUid)
        {
            failReq(httpId, cb, "only host can start");
            return;
        }
        if (gMode != MODE_LOBBY)
        {
            failReq(httpId, cb, "not in lobby");
            return;
        }
        if (llGetListLength(gJoined) < 2)
        {
            failReq(httpId, cb, "need at least 2 joined");
            return;
        }
        stashPending(httpId, cb, "start", uid);
        beginTrackReset(FALSE);
        return;
    }
    if (action == "event")
    {
        payload = llDumpList2String(llParseStringKeepNulls(payload, ["%7C"], []), "|");
        if (payload == "")
        {
            httpResp(httpId, cb, "{\"ok\":false,\"error\":\"missing p\"}");
            return;
        }
        if (!emitterOk(uid))
        {
            httpResp(httpId, cb, "{\"ok\":false,\"error\":\"no emitter\"}");
            return;
        }
        if (llGetSubString(payload, 0, 5) == "BOARD|")
        {
            llMessageLinked(LINK_THIS, HTTP_CMD, payload, NULL_KEY);
            httpResp(httpId, cb, "{\"ok\":true}");
            return;
        }
        if (takeNamesEvent(payload))
        {
            llMessageLinked(LINK_SET, DISPLAY_CMD_EVENT, payload, NULL_KEY);
            httpResp(httpId, cb, "{\"ok\":true}");
            return;
        }
        llMessageLinked(LINK_SET, DISPLAY_CMD_EVENT, payload, NULL_KEY);
        httpResp(httpId, cb, "{\"ok\":true}");
        return;
    }
    failReq(httpId, cb, "unknown action");
}

// Http asks before mint/claim: BGATE|op|uid|seatHint  →  BGATEOK|op|seat|room  or BGATEFAIL|err
gateBrowser(string op, key uid, integer seatHint)
{
    integer seat = requireSeatedActive(uid, seatHint);
    if (seat < 0)
    {
        llMessageLinked(LINK_THIS, HTTP_CMD, "BGATEFAIL|must be seated and active", NULL_KEY);
        return;
    }
    if (gMode != MODE_LOBBY && gMode != MODE_MATCH)
    {
        llMessageLinked(LINK_THIS, HTTP_CMD, "BGATEFAIL|no open match", NULL_KEY);
        return;
    }
    if (uid == gHostUid)
    {
        llMessageLinked(LINK_THIS, HTTP_CMD, "BGATEFAIL|host must play in HUD", NULL_KEY);
        return;
    }
    if (!isJoined(uid))
    {
        llMessageLinked(LINK_THIS, HTTP_CMD, "BGATEFAIL|join the room first", NULL_KEY);
        return;
    }
    if (gRoomCode == "")
    {
        llMessageLinked(LINK_THIS, HTTP_CMD, "BGATEFAIL|no room code", NULL_KEY);
        return;
    }
    llMessageLinked(LINK_THIS, HTTP_CMD,
        "BGATEOK|" + op + "|" + (string)seat + "|" + gRoomCode, NULL_KEY);
}

default
{
    state_entry()
    {
        initSeats();
        clearPendingHttp();
        gMode = MODE_IDLE;
        gSoloUid = NULL_KEY;
        gHostUid = NULL_KEY;
        gRoomCode = "";
        gJoined = [];
        gFamily = llLinksetDataRead(LSD_FAM);
        clearBoardStore();
        llListen(tableChannel(), "", NULL_KEY, "");
        llSetTimerEvent(2.0);
        llMessageLinked(LINK_THIS, HTTP_CMD, "NEEDCAP", NULL_KEY);
        llMessageLinked(LINK_THIS, HTTP_CMD, "ENTNEED|1", NULL_KEY);
        pushStatus();
        llSleep(0.1);
        llOwnerSay("Parlor hub ready. Free=" + (string)llGetFreeMemory());
    }

    on_rez(integer p)
    {
        llResetScript();
    }

    changed(integer change)
    {
        if (change & CHANGED_OWNER)
        {
            // LSD outlives reset — drop prior owner's selected family.
            gFamily = "";
            llLinksetDataWrite(LSD_FAM, "");
            llResetScript();
        }
    }

    link_message(integer sender, integer num, string str, key id)
    {
        if (num == DISPLAY_RSP_RESET_DONE)
        {
            if (gMode == MODE_RESETTING) finishReset();
            return;
        }
        if (num == DISPLAY_CMD_NEED_CAP)
        {
            sendDisplayCap();
            return;
        }
        if (num == HTTP_CMD)
        {
            if (llGetSubString(str, 0, 3) == "CAP|")
            {
                gCapUrl = llGetSubString(str, 4, -1);
                sendDisplayCap();
                announceAllSeated();
                pushStatus();
                return;
            }
            // Http set_family / entitlement clear → sync CN_READY family.
            if (llGetSubString(str, 0, 6) == "FAMSET|")
            {
                gFamily = llGetSubString(str, 7, -1);
                announceAllSeated();
                pushStatus();
                return;
            }
            if (llGetSubString(str, 0, 5) == "BGATE|")
            {
                list gp = llParseStringKeepNulls(str, ["|"], []);
                string op = llList2String(gp, 1);
                key uid = (key)llList2String(gp, 2);
                integer seatHint = -1;
                if (llList2String(gp, 3) != "") seatHint = (integer)llList2String(gp, 3);
                gateBrowser(op, uid, seatHint);
                return;
            }
            if (llGetSubString(str, 0, 3) == "REQ|")
            {
                list parts = llParseStringKeepNulls(str, ["|"], []);
                key httpId = (key)llList2String(parts, 1);
                string cb = llList2String(parts, 2);
                string action = llList2String(parts, 3);
                key uid = (key)llList2String(parts, 4);
                string seatStr = llList2String(parts, 5);
                integer seatHint = -1;
                if (seatStr != "") seatHint = (integer)seatStr;
                string pname = llList2String(parts, 6);
                integer nPlayers = (integer)llList2String(parts, 7);
                string payload = "";
                integer i;
                for (i = 8; i < llGetListLength(parts); i++)
                {
                    if (i > 8) payload += "|";
                    payload += llList2String(parts, i);
                }
                if (uid == NULL_KEY && action != "status")
                {
                    failReq(httpId, cb, "uid required");
                    return;
                }
                handleHttpReq(httpId, cb, action, uid, seatHint, pname, nPlayers, payload);
            }
            return;
        }
        if (num == AVSITTER_SITTER)
        {
            onSit(id, (integer)str);
            return;
        }
        if (num != AVSITTER_STAND) return;
        key av = id;
        integer seat = -1;
        if (av != NULL_KEY) seat = seatOf(av);
        if (seat < 0)
        {
            key fromStr = (key)str;
            if (fromStr != NULL_KEY)
            {
                av = fromStr;
                seat = seatOf(av);
            }
        }
        if (seat < 0)
        {
            integer s = (integer)str;
            if (s >= 0 && s < MAX_SEATS)
            {
                seat = s;
                if (av == NULL_KEY) av = llList2Key(gSeatAv, seat);
            }
        }
        sendHudDetach(av, seat);
        if (seat >= 0 && av != NULL_KEY)
        {
            // Active play: keep seat + lock for STAND_GRACE_SEC so the same avatar can re-sit.
            if (gMode == MODE_MATCH || gMode == MODE_SOLO)
            {
                clearGraceFor(av);
                gGrace += [av, seat, llGetUnixTime() + (integer)STAND_GRACE_SEC];
                // Furware must not keep a live "*N Name score" line while the chair is empty.
                if (gMode == MODE_SOLO)
                {
                    llMessageLinked(LINK_SET, DISPLAY_CMD_RESET, "", NULL_KEY);
                }
                else
                {
                    llMessageLinked(LINK_SET, DISPLAY_CMD_EVENT, "CLEARSEAT|" + (string)seat, NULL_KEY);
                    if (othersSeated(seat) == 0) setDisplayMedia(FALSE);
                }
                pushStatus();
                return;
            }
            // Lobby: host leave dissolves; guests get a short reconnect window.
            if (gMode == MODE_LOBBY && av == gHostUid)
            {
                clearGraceFor(av);
                forfeitAvatar(av);
                clearSeatRoster(seat);
                llMessageLinked(LINK_SET, DISPLAY_CMD_RESET, "", NULL_KEY);
                pushStatus();
                return;
            }
        }
        clearGraceFor(av);
        gGrace += [av, seat, llGetUnixTime() + (integer)STAND_GRACE_SEC];
        if (seat >= 0)
        {
            llMessageLinked(LINK_SET, DISPLAY_CMD_EVENT, "CLEARSEAT|" + (string)seat, NULL_KEY);
        }
        // Empty table → unload MoAP so the default texture shows (not Hand & Foot attract).
        if (seat < 0 || othersSeated(seat) == 0) setDisplayMedia(FALSE);
        pushStatus();
    }

    object_rez(key objId)
    {
        if (llGetListLength(gRezQueue) < 3) return;
        integer ch = llList2Integer(gRezQueue, 0);
        key av = llList2Key(gRezQueue, 1);
        integer seat = llList2Integer(gRezQueue, 2);
        gRezQueue = llDeleteSubList(gRezQueue, 0, 2);
        string msg = sendReady(av, seat);
        if (msg == "") return;
        llRegionSayTo(objId, ch, msg);
        integer wasEmpty = (llGetListLength(gHudReadyQueue) == 0);
        gHudReadyQueue += [objId, ch, msg];
        if (wasEmpty) llSetTimerEvent(0.6);
        if (seat >= 0 && seat < MAX_SEATS)
        {
            gHudObj = llListReplaceList(gHudObj, [objId], seat, seat);
        }
    }

    listen(integer channel, string name, key id, string msg)
    {
        if (channel != tableChannel()) return;
        if (llGetSubString(msg, 0, 7) != "CN_HELLO") return;
        list parts = llParseStringKeepNulls(msg, ["|"], []);
        key uid = (key)llList2String(parts, 1);
        if (uid == NULL_KEY) uid = id;
        integer seat = seatOf(uid);
        if (seat < 0) return;
        sendReady(uid, seat);
    }

    timer()
    {
        pumpHudReadyQueue();
        if (llGetListLength(gHudReadyQueue) == 0) llSetTimerEvent(2.0);
        processGrace();
        if (gMode == MODE_RESETTING && gResetDeadline > 0)
        {
            if (llGetUnixTime() >= gResetDeadline) finishReset();
        }
    }
}
