// Parlor Hub — game lock, lobby, and HTTP actions.
// Same prim as Parlor_Table.lsl. Compile: Mono.
// Seats live in linkset data cn.seats, written by Parlor_Table.
// See Docs/PLAN_PARLOR_HUB.md

integer DISPLAY_CMD_EVENT = 91001;
integer DISPLAY_CMD_START = 91002;
integer DISPLAY_CMD_RESET = 91003;
integer DISPLAY_RSP_RESET_DONE = 91004;
integer DISPLAY_CMD_NEED_CAP = 91006;
integer DISPLAY_CMD_MEDIA = 91008;
integer HTTP_CMD = 92001;
integer LOCK_CMD = 92003;
string LSD_FAM = "cn.fam";
string LSD_SEATS = "cn.seats";
integer MAX_SEATS = 4;
float STAND_GRACE_SEC = 60.0;
integer RESET_TIMEOUT_SEC = 6;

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
string gFamily = "";

key gPendingHttp = NULL_KEY;
string gPendingCb = "";
string gPendingAction = "";
key gPendingUid = NULL_KEY;
integer gResetDeadline = 0;
integer gPendingPlayers = 1;
list gGrace = [];

string scrub(string s)
{
    s = llDumpList2String(llParseStringKeepNulls(s, ["|"], []), " ");
    s = llDumpList2String(llParseStringKeepNulls(s, ["^"], []), " ");
    return llDumpList2String(llParseStringKeepNulls(s, ["~"], []), " ");
}

list seatRow(integer seat)
{
    list rows = llParseStringKeepNulls(llLinksetDataRead(LSD_SEATS), ["^"], []);
    if (seat < 0 || seat >= llGetListLength(rows)) return ["", "0", ""];
    list c = llParseStringKeepNulls(llList2String(rows, seat), ["~"], []);
    string uid = "";
    string active = "0";
    string nm = "";
    if (llGetListLength(c) > 0) uid = llList2String(c, 0);
    if (llGetListLength(c) > 1) active = llList2String(c, 1);
    if (llGetListLength(c) > 2) nm = llList2String(c, 2);
    return [uid, active, nm];
}

integer seatOf(key av)
{
    integer i;
    for (i = 0; i < MAX_SEATS; i++)
    {
        if ((key)llList2String(seatRow(i), 0) == av) return i;
    }
    return -1;
}

integer seatedCount()
{
    integer n = 0;
    integer i;
    for (i = 0; i < MAX_SEATS; i++)
    {
        if ((key)llList2String(seatRow(i), 0) != NULL_KEY) n++;
    }
    return n;
}

integer othersSeated(integer exceptSeat)
{
    integer n = 0;
    integer i;
    for (i = 0; i < MAX_SEATS; i++)
    {
        if (i != exceptSeat && (key)llList2String(seatRow(i), 0) != NULL_KEY) n++;
    }
    return n;
}

setDisplayMedia(integer on)
{
    if (on) llMessageLinked(LINK_SET, DISPLAY_CMD_MEDIA, "1", NULL_KEY);
    else llMessageLinked(LINK_SET, DISPLAY_CMD_MEDIA, "0", NULL_KEY);
}

integer activeCount()
{
    integer n = 0;
    integer i;
    for (i = 0; i < MAX_SEATS; i++)
    {
        list r = seatRow(i);
        if ((integer)llList2String(r, 1) && (key)llList2String(r, 0) != NULL_KEY) n++;
    }
    return n;
}

integer isJoined(key av)
{
    return llListFindList(gJoined, [av]) >= 0;
}

string seatName(integer seat)
{
    return llList2String(seatRow(seat), 2);
}

toTable(string msg)
{
    llMessageLinked(LINK_THIS, LOCK_CMD, msg, NULL_KEY);
}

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
        list r = seatRow(i);
        key av = (key)llList2String(r, 0);
        if (av == NULL_KEY) jump rnext;
        if (rost != "") rost += "^";
        rost += (string)i + "~" + (string)av + "~" + llList2String(r, 1)
            + "~" + (string)isJoined(av) + "~" + scrub(llList2String(r, 2));
        @rnext;
    }
    string gr = "";
    for (i = 0; i < llGetListLength(gGrace); i += 3)
    {
        if (gr != "") gr += "^";
        integer seat = llList2Integer(gGrace, i + 1);
        string nm = "";
        if (seat >= 0 && seat < MAX_SEATS) nm = scrub(seatName(seat));
        gr += (string)llList2Key(gGrace, i) + "~" + (string)seat
            + "~" + (string)llList2Integer(gGrace, i + 2) + "~" + nm;
    }
    return (string)ok + "|" + mode + "|" + (string)activeCount() + "|" + (string)seatedCount()
        + "|" + scrub(gRoomCode) + "|" + (string)gHostUid + "|" + (string)gSoloUid
        + "|" + rost + "|" + gr + "|" + scrub(err);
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

clearPendingHttp()
{
    gPendingHttp = NULL_KEY;
    gPendingCb = "";
    gPendingAction = "";
    gPendingUid = NULL_KEY;
    gResetDeadline = 0;
}

beginTrackReset(integer clearLock)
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
    llMessageLinked(LINK_THIS, HTTP_CMD, "BCLR|", NULL_KEY);
    llMessageLinked(LINK_SET, DISPLAY_CMD_RESET, "", NULL_KEY);
    pushStatus();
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

releaseGameLock()
{
    if (gMode == MODE_IDLE || gMode == MODE_RESETTING)
    {
        gSoloUid = NULL_KEY;
        gHostUid = NULL_KEY;
        gRoomCode = "";
        gJoined = [];
        llMessageLinked(LINK_THIS, HTTP_CMD, "BCLEAR|", NULL_KEY);
        return;
    }
    beginTrackReset(TRUE);
}

forfeitAvatar(key av)
{
    integer seat = seatOf(av);
    if (seat >= 0)
    {
        toTable("ACTIVE|" + (string)seat + "|0|");
        llMessageLinked(LINK_THIS, HTTP_CMD, "BCLEAR|" + (string)seat, NULL_KEY);
    }
    integer j = llListFindList(gJoined, [av]);
    if (j >= 0) gJoined = llDeleteSubList(gJoined, j, j);
    if (gMode == MODE_SOLO && av == gSoloUid)
    {
        releaseGameLock();
        return;
    }
    if (gMode == MODE_LOBBY || gMode == MODE_MATCH)
    {
        if (av == gHostUid)
        {
            releaseGameLock();
            return;
        }
        if (gMode == MODE_MATCH && llGetListLength(gJoined) < 2) releaseGameLock();
    }
    pushStatus();
}

integer clearGraceFor(key av)
{
    integer idx = llListFindList(gGrace, [av]);
    if (idx < 0) return FALSE;
    if (idx % 3) return FALSE;
    gGrace = llDeleteSubList(gGrace, idx, idx + 2);
    return TRUE;
}

processGrace()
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
            if (seatOf(av) == seat)
            {
                forfeitAvatar(av);
                toTable("DROP|" + (string)seat);
                pushStatus();
            }
        }
        else i += 3;
    }
}

string seatPipe(integer uids)
{
    string s = "";
    integer i;
    for (i = 0; i < MAX_SEATS; i++)
    {
        if (i) s += "|";
        list r = seatRow(i);
        if (uids) s += llList2String(r, 0);
        else
        {
            string nm = scrub(llList2String(r, 2));
            key av = (key)llList2String(r, 0);
            if (nm == "" && av != NULL_KEY) nm = scrub(llGetDisplayName(av));
            s += nm;
        }
    }
    return s;
}

finishReset()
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
        integer humanSeat = seatOf(uid);
        if (humanSeat < 0) humanSeat = 0;
        integer nPlayers = gPendingPlayers;
        if (nPlayers < 1) nPlayers = 1;
        if (nPlayers > MAX_SEATS) nPlayers = MAX_SEATS;
        llMessageLinked(LINK_SET, DISPLAY_CMD_START,
            "solo|" + (string)nPlayers + "|" + (string)humanSeat + "|" + seatPipe(TRUE) + "|" + seatPipe(FALSE),
            NULL_KEY);
        gPendingPlayers = 1;
        okReq(httpId, cb);
        return;
    }
    if (action == "create")
    {
        llMessageLinked(LINK_THIS, HTTP_CMD, "BCLEAR|", NULL_KEY);
        gMode = MODE_LOBBY;
        gHostUid = uid;
        gSoloUid = NULL_KEY;
        gRoomCode = mintRoomCode();
        gJoined = [uid];
        pushStatus();
        okReq(httpId, cb);
        return;
    }
    if (action == "start")
    {
        gMode = MODE_MATCH;
        string s = "match";
        integer i;
        for (i = 0; i < MAX_SEATS; i++)
        {
            s += "|";
            key av = (key)llList2String(seatRow(i), 0);
            if (av != NULL_KEY && isJoined(av)) s += (string)av;
        }
        llMessageLinked(LINK_SET, DISPLAY_CMD_START, s + "|" + seatPipe(FALSE), NULL_KEY);
        okReq(httpId, cb);
        return;
    }
    gMode = MODE_IDLE;
    gSoloUid = NULL_KEY;
    gHostUid = NULL_KEY;
    gRoomCode = "";
    gJoined = [];
    llMessageLinked(LINK_THIS, HTTP_CMD, "BCLEAR|", NULL_KEY);
    llMessageLinked(LINK_THIS, HTTP_CMD, "BCLR|", NULL_KEY);
    pushStatus();
}

integer requireSeatedActive(key uid, integer seatHint)
{
    integer seat = seatOf(uid);
    if (seat < 0) return -1;
    if (seatHint >= 0 && seatHint != seat) return -2;
    if (!(integer)llList2String(seatRow(seat), 1)) return -3;
    return seat;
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
        toTable("ACTIVE|" + (string)seat + "|1|" + pname);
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
        gPendingHttp = httpId;
        gPendingCb = cb;
        gPendingAction = "claim_solo";
        gPendingUid = uid;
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
        gPendingHttp = httpId;
        gPendingCb = cb;
        gPendingAction = "create";
        gPendingUid = uid;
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
        pushStatus();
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
        integer i;
        for (i = 0; i < MAX_SEATS; i++)
        {
            list row = seatRow(i);
            key av = (key)llList2String(row, 0);
            if (av != NULL_KEY && (integer)llList2String(row, 1))
            {
                if (!isJoined(av) && llGetListLength(gJoined) < MAX_SEATS) gJoined += [av];
            }
        }
        if (llGetListLength(gJoined) < 2)
        {
            failReq(httpId, cb, "need at least 2 joined");
            return;
        }
        gPendingHttp = httpId;
        gPendingCb = cb;
        gPendingAction = "start";
        gPendingUid = uid;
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
        integer emitter = FALSE;
        if (gMode == MODE_SOLO && uid == gSoloUid) emitter = TRUE;
        if (gMode == MODE_MATCH && uid == gHostUid) emitter = TRUE;
        if (!emitter)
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
        if (llGetSubString(payload, 0, 5) == "NAMES|")
        {
            toTable(payload);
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
    llMessageLinked(LINK_THIS, HTTP_CMD, "BGATEOK|" + op + "|" + (string)seat + "|" + gRoomCode, NULL_KEY);
}

onSit(key av)
{
    clearGraceFor(av);
    if (gMode == MODE_IDLE) llMessageLinked(LINK_THIS, HTTP_CMD, "ENTNEED|1", NULL_KEY);
    pushStatus();
}

onStand(integer seat, key av)
{
    if (seat >= 0 && av != NULL_KEY)
    {
        if (gMode == MODE_MATCH || gMode == MODE_SOLO)
        {
            clearGraceFor(av);
            gGrace += [av, seat, llGetUnixTime() + (integer)STAND_GRACE_SEC];
            if (gMode == MODE_SOLO) llMessageLinked(LINK_SET, DISPLAY_CMD_RESET, "", NULL_KEY);
            else
            {
                llMessageLinked(LINK_SET, DISPLAY_CMD_EVENT, "CLEARSEAT|" + (string)seat, NULL_KEY);
                if (othersSeated(seat) == 0) setDisplayMedia(FALSE);
            }
            pushStatus();
            return;
        }
        if (gMode == MODE_LOBBY && av == gHostUid)
        {
            clearGraceFor(av);
            forfeitAvatar(av);
            toTable("DROP|" + (string)seat);
            llMessageLinked(LINK_SET, DISPLAY_CMD_RESET, "", NULL_KEY);
            pushStatus();
            return;
        }
    }
    clearGraceFor(av);
    gGrace += [av, seat, llGetUnixTime() + (integer)STAND_GRACE_SEC];
    if (seat >= 0) llMessageLinked(LINK_SET, DISPLAY_CMD_EVENT, "CLEARSEAT|" + (string)seat, NULL_KEY);
    if (seat < 0 || othersSeated(seat) == 0) setDisplayMedia(FALSE);
    pushStatus();
}

default
{
    state_entry()
    {
        clearPendingHttp();
        gMode = MODE_IDLE;
        gJoined = [];
        gFamily = llLinksetDataRead(LSD_FAM);
        llMessageLinked(LINK_THIS, HTTP_CMD, "ENTNEED|1", NULL_KEY);
        llSetTimerEvent(2.0);
        pushStatus();
        llSleep(0.1);
        llOwnerSay("Parlor lock ready. Free=" + (string)llGetFreeMemory());
    }

    on_rez(integer p)
    {
        llResetScript();
    }

    changed(integer change)
    {
        if (change & CHANGED_OWNER)
        {
            gFamily = "";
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
            llMessageLinked(LINK_THIS, HTTP_CMD, "NEEDCAP", NULL_KEY);
            return;
        }
        if (num == LOCK_CMD)
        {
            if (str == "RESET")
            {
                clearPendingHttp();
                gMode = MODE_IDLE;
                gSoloUid = NULL_KEY;
                gHostUid = NULL_KEY;
                gRoomCode = "";
                gJoined = [];
                gGrace = [];
                llMessageLinked(LINK_THIS, HTTP_CMD, "BCLEAR|", NULL_KEY);
                llMessageLinked(LINK_THIS, HTTP_CMD, "BCLR|", NULL_KEY);
                pushStatus();
                return;
            }
            if (llGetSubString(str, 0, 3) == "SIT|")
            {
                list p = llParseStringKeepNulls(str, ["|"], []);
                onSit((key)llList2String(p, 2));
                return;
            }
            if (llGetSubString(str, 0, 5) == "LEAVE|")
            {
                list p = llParseStringKeepNulls(str, ["|"], []);
                forfeitAvatar((key)llList2String(p, 2));
                return;
            }
            if (llGetSubString(str, 0, 5) == "STAND|")
            {
                list p = llParseStringKeepNulls(str, ["|"], []);
                onStand((integer)llList2String(p, 1), (key)llList2String(p, 2));
            }
            return;
        }
        if (num != HTTP_CMD) return;
        if (llGetSubString(str, 0, 3) == "CAP|")
        {
            pushStatus();
            return;
        }
        if (llGetSubString(str, 0, 6) == "FAMSET|")
        {
            gFamily = llGetSubString(str, 7, -1);
            pushStatus();
            return;
        }
        if (str == "NEEDSTATUS")
        {
            pushStatus();
            return;
        }
        if (llGetSubString(str, 0, 5) == "BGATE|")
        {
            list gp = llParseStringKeepNulls(str, ["|"], []);
            integer seatHint = -1;
            if (llList2String(gp, 3) != "") seatHint = (integer)llList2String(gp, 3);
            gateBrowser(llList2String(gp, 1), (key)llList2String(gp, 2), seatHint);
            return;
        }
        if (llGetSubString(str, 0, 3) == "REQ|")
        {
            list parts = llParseStringKeepNulls(str, ["|"], []);
            key httpId = (key)llList2String(parts, 1);
            string cb = llList2String(parts, 2);
            string action = llList2String(parts, 3);
            key uid = (key)llList2String(parts, 4);
            integer seatHint = -1;
            if (llList2String(parts, 5) != "") seatHint = (integer)llList2String(parts, 5);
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
            handleHttpReq(httpId, cb, action, uid, seatHint, llList2String(parts, 6), (integer)llList2String(parts, 7), payload);
        }
    }

    timer()
    {
        processGrace();
        if (gMode == MODE_RESETTING && gResetDeadline > 0)
        {
            if (llGetUnixTime() >= gResetDeadline) finishReset();
        }
    }
}
