// Parlor Hub — HTTP-IN JSONP + status JSON.
// Drop in the SAME prim as Parlor_Table.lsl, Parlor_Lock.lsl, and Parlor_Xp.lsl.
// Compile: Mono. Experience lives in Parlor_Xp.lsl so this script has heap room.
// Lock sends compact STATUS/RESP pipes; this script expands them to JSON.
// See Docs/PLAN_PARLOR_HUB.md
//
// Http ↔ Lock: HTTP_CMD = 92001
//   Http → Lock: REQ|…  BGATE|  NEEDSTATUS
//   Http → Table: CAP|
//   Lock → Http: RESP|cb|<pipe or {json}>  STATUS|<pipe>  BOARD|  BCLR|  BCLEAR|
//                BGATEOK|  BGATEFAIL|
// Http ↔ Xp: XP_CMD = 92002
//   Http → Xp: SETFAM|cb|uid|family  REFRESH|cb  ENTNEED is sent by Lock on 92001
//   Xp → Http: XPDONE|cb|error  XPREF|

integer HTTP_CMD = 92001;
integer XP_CMD = 92002;
float CAP_RETRY_SEC = 6.0;
integer MAX_SEATS = 4;
integer BROWSER_TOKEN_TTL = 600;
string LSD_FAM = "cn.fam";
string LSD_ENT = "cn.ent";
string LSD_ENTO = "cn.ento";
string LSD_FREE = "cn.free";
string FREE_FAMILIES = "rowshambo";
integer BOARD_IN_STATUS_MAX = 900;
integer BOARD_STORE_MAX = 1600;
integer STATUS_MIN_FREE = 8000;

string gCapUrl = "";
integer gCapRetry = 0;
string gPipe = "1|idle|0|0||||||";
string gReply = "";
string gBoard = "";
string gBoardAcc = "";
integer gBoardNext = 0;
integer gBoardTot = 0;

list gBrowserTok = [];
list gBrowserExp = [];

key gPendHttp = NULL_KEY;
string gPendCb = "";
string gPendOp = "";
key gPendUid = NULL_KEY;
string gPendToken = "";

string jsonEscape(string s)
{
    if (llSubStringIndex(s, "\\") < 0 && llSubStringIndex(s, "\"") < 0 && llSubStringIndex(s, "\n") < 0)
        return s;
    s = llDumpList2String(llParseStringKeepNulls(s, ["\\"], []), "\\\\");
    s = llDumpList2String(llParseStringKeepNulls(s, ["\""], []), "\\\"");
    return llDumpList2String(llParseStringKeepNulls(s, ["\n"], []), "\\n");
}

string freeFamilies()
{
    string shared = llLinksetDataRead(LSD_FREE);
    if (shared == "") return FREE_FAMILIES;
    return FREE_FAMILIES + "," + shared;
}

string expandStatus(string pipe)
{
    if (pipe == "") return "{\"ok\":false}";
    if (llGetSubString(pipe, 0, 0) == "{") return pipe;
    list p = llParseStringKeepNulls(pipe, ["|"], []);
    integer ok = (integer)llList2String(p, 0);
    string mode = llList2String(p, 1);
    string active = llList2String(p, 2);
    string seated = llList2String(p, 3);
    string room = llList2String(p, 4);
    string host = llList2String(p, 5);
    string solo = llList2String(p, 6);
    string rost = llList2String(p, 7);
    string gr = llList2String(p, 8);
    string err = "";
    if (llGetListLength(p) > 9) err = llList2String(p, 9);
    string roster = "[";
    integer first = TRUE;
    if (rost != "")
    {
        list rows = llParseStringKeepNulls(rost, ["^"], []);
        integer i;
        integer n = llGetListLength(rows);
        for (i = 0; i < n; i++)
        {
            list c = llParseStringKeepNulls(llList2String(rows, i), ["~"], []);
            if (llGetListLength(c) < 5) jump rskip;
            if (!first) roster += ",";
            first = FALSE;
            roster += "{\"seat\":" + llList2String(c, 0)
                + ",\"uid\":\"" + llList2String(c, 1)
                + "\",\"active\":" + llList2String(["false", "true"], (integer)llList2String(c, 2))
                + ",\"joined\":" + llList2String(["false", "true"], (integer)llList2String(c, 3))
                + ",\"name\":\"" + jsonEscape(llList2String(c, 4)) + "\"}";
            @rskip;
        }
    }
    roster += "]";
    string grace = "[";
    first = TRUE;
    integer now = llGetUnixTime();
    if (gr != "")
    {
        list grows = llParseStringKeepNulls(gr, ["^"], []);
        integer gi;
        integer gn = llGetListLength(grows);
        for (gi = 0; gi < gn; gi++)
        {
            list c = llParseStringKeepNulls(llList2String(grows, gi), ["~"], []);
            if (llGetListLength(c) < 3) jump gskip;
            integer untilUnix = (integer)llList2String(c, 2);
            string nm = "";
            if (llGetListLength(c) > 3) nm = llList2String(c, 3);
            if (!first) grace += ",";
            first = FALSE;
            grace += "{\"uid\":\"" + llList2String(c, 0)
                + "\",\"seat\":" + llList2String(c, 1)
                + ",\"until\":" + (string)untilUnix
                + ",\"secondsLeft\":" + (string)(untilUnix - now)
                + ",\"name\":\"" + jsonEscape(nm) + "\"}";
            @gskip;
        }
    }
    grace += "]";
    string j = "{\"ok\":" + llList2String(["false", "true"], ok)
        + ",\"tableId\":\"" + (string)llGetKey()
        + "\",\"mode\":\"" + jsonEscape(mode)
        + "\",\"activeCount\":" + active
        + ",\"seatedCount\":" + seated
        + ",\"roomCode\":\"" + jsonEscape(room)
        + "\",\"hostUid\":\"" + host
        + "\",\"soloUid\":\"" + solo
        + "\",\"grace\":" + grace
        + ",\"roster\":" + roster;
    if (err != "") j += ",\"error\":\"" + jsonEscape(err) + "\"";
    return j + "}";
}

string withBoard(string status)
{
    if (gBoard == "") return status;
    integer n = llStringLength(status);
    if (n < 2) return status;
    if (llGetSubString(status, n - 1, n - 1) != "}") return status;
    if (llStringLength(gBoard) > BOARD_IN_STATUS_MAX) return status;
    if (llGetFreeMemory() < STATUS_MIN_FREE) return status;
    return llGetSubString(status, 0, n - 2) + ",\"board\":\"" + jsonEscape(gBoard) + "\"}";
}

string withHouse(string status)
{
    integer n = llStringLength(status);
    if (n < 2) return status;
    if (llGetSubString(status, n - 1, n - 1) != "}") return status;
    string packed = llLinksetDataRead("cn.hf");
    string owner = (string)llGetOwner();
    return llGetSubString(status, 0, n - 2)
        + ",\"ownerUid\":\"" + owner
        + "\",\"house\":\"" + jsonEscape(packed) + "\"}";
}

string withHub(string status)
{
    integer n = llStringLength(status);
    if (n < 2) return status;
    if (llGetSubString(status, n - 1, n - 1) != "}") return status;
    string fam = llLinksetDataRead(LSD_FAM);
    string ent = "";
    if (llLinksetDataRead(LSD_ENTO) == (string)llGetOwner()) ent = llLinksetDataRead(LSD_ENT);
    ent = freeFamilies() + "," + ent;
    return llGetSubString(status, 0, n - 2)
        + ",\"hub\":true"
        + ",\"family\":\"" + jsonEscape(fam)
        + "\",\"entitlements\":\"" + jsonEscape(ent) + "\"}";
}

string statusOut(string status)
{
    string s = withBoard(status);
    s = withHouse(s);
    s = withHub(s);
    return s;
}

refreshReply()
{
    gReply = statusOut(expandStatus(gPipe));
}

string replyStatus()
{
    if (gReply == "") refreshReply();
    return gReply;
}

integer statusIsIdle()
{
    list p = llParseStringKeepNulls(gPipe, ["|"], []);
    return (llList2String(p, 1) == "idle");
}

integer statusHasUid(string uid)
{
    if (uid == "") return FALSE;
    return (llSubStringIndex(gPipe, uid) >= 0);
}

list parseQuery(string qs)
{
    list out = [];
    list pairs = llParseString2List(qs, ["&"], []);
    integer i;
    integer n = llGetListLength(pairs);
    for (i = 0; i < n; i++)
    {
        string pair = llList2String(pairs, i);
        integer eq = llSubStringIndex(pair, "=");
        if (eq >= 0)
        {
            out += [
                llUnescapeURL(llGetSubString(pair, 0, eq - 1)),
                llDumpList2String(llParseStringKeepNulls(llUnescapeURL(llGetSubString(pair, eq + 1, -1)), ["+"], []), " ")
            ];
        }
    }
    return out;
}

string qget(list params, string name)
{
    integer idx = llListFindList(params, [name]);
    if (idx < 0) return "";
    return llList2String(params, idx + 1);
}

integer cbOk(string cb)
{
    if (cb == "" || llStringLength(cb) > 64) return FALSE;
    return TRUE;
}

sendJsonp(key httpId, string callback, string json)
{
    if (httpId == NULL_KEY) return;
    if (!cbOk(callback))
    {
        llSetContentType(httpId, CONTENT_TYPE_TEXT);
        llHTTPResponse(httpId, 400, "{\"ok\":false}");
        return;
    }
    llSetContentType(httpId, CONTENT_TYPE_TEXT);
    llHTTPResponse(httpId, 200, callback + "(" + json + ");");
}

toTable(string msg)
{
    llMessageLinked(LINK_THIS, HTTP_CMD, msg, NULL_KEY);
}

toXp(string msg, key id)
{
    llMessageLinked(LINK_THIS, XP_CMD, msg, id);
}

clearBoard()
{
    gBoard = "";
    gBoardAcc = "";
    gBoardNext = 0;
    gBoardTot = 0;
    refreshReply();
}

initBrowser()
{
    gBrowserTok = ["", "", "", ""];
    gBrowserExp = [0, 0, 0, 0];
}

clearBrowserSeat(integer seat)
{
    if (seat < 0 || seat >= MAX_SEATS) return;
    gBrowserTok = llListReplaceList(gBrowserTok, [""], seat, seat);
    gBrowserExp = llListReplaceList(gBrowserExp, [0], seat, seat);
}

clearAllBrowser()
{
    integer i;
    for (i = 0; i < MAX_SEATS; i++) clearBrowserSeat(i);
}

clearPend()
{
    gPendHttp = NULL_KEY;
    gPendCb = "";
    gPendOp = "";
    gPendUid = NULL_KEY;
    gPendToken = "";
}

string mintToken()
{
    string k = (string)llGenerateKey();
    return llToLower(llDumpList2String(llParseString2List(k, ["-"], []), ""));
}

string statusWithToken(string token, integer exp)
{
    string j = replyStatus();
    integer n = llStringLength(j);
    if (n < 2) return "{\"ok\":false,\"error\":\"no status\"}";
    return llGetSubString(j, 0, n - 2)
        + ",\"token\":\"" + jsonEscape(token)
        + "\",\"exp\":" + (string)exp + "}";
}

integer takeBoardChunk(string payload)
{
    list bp = llParseStringKeepNulls(payload, ["|"], []);
    if (llList2String(bp, 0) != "BOARD") return FALSE;
    integer idx = (integer)llList2String(bp, 1);
    integer tot = (integer)llList2String(bp, 2);
    string chunk = "";
    integer k;
    integer n = llGetListLength(bp);
    for (k = 3; k < n; k++)
    {
        if (k > 3) chunk += "|";
        chunk += llList2String(bp, k);
    }
    if (tot < 1) tot = 1;
    if (idx == 0)
    {
        gBoardAcc = chunk;
        gBoardNext = 1;
        gBoardTot = tot;
    }
    else
    {
        if (idx != gBoardNext) return TRUE;
        if (tot != gBoardTot) return TRUE;
        if (llStringLength(gBoardAcc) + llStringLength(chunk) > BOARD_STORE_MAX)
        {
            clearBoard();
            return TRUE;
        }
        gBoardAcc += chunk;
        gBoardNext += 1;
    }
    if (gBoardNext >= gBoardTot)
    {
        if (llStringLength(gBoardAcc) > BOARD_STORE_MAX)
        {
            clearBoard();
            return TRUE;
        }
        gBoard = gBoardAcc;
        gBoardAcc = "";
        gBoardNext = 0;
        gBoardTot = 0;
        refreshReply();
    }
    return TRUE;
}

requestCap()
{
    llRequestSecureURL();
}

failPend(string err)
{
    if (gPendHttp == NULL_KEY) return;
    sendJsonp(gPendHttp, gPendCb, "{\"ok\":false,\"error\":\"" + jsonEscape(err) + "\"}");
    clearPend();
}

finishMint(integer seat)
{
    string token = mintToken();
    integer exp = llGetUnixTime() + BROWSER_TOKEN_TTL;
    gBrowserTok = llListReplaceList(gBrowserTok, [token], seat, seat);
    gBrowserExp = llListReplaceList(gBrowserExp, [exp], seat, seat);
    sendJsonp(gPendHttp, gPendCb, statusWithToken(token, exp));
    clearPend();
}

finishClaim(integer seat)
{
    string want = llToLower(llStringTrim(gPendToken, STRING_TRIM));
    if (want == "")
    {
        failPend("token required");
        return;
    }
    if (want != llList2String(gBrowserTok, seat))
    {
        failPend("bad token");
        return;
    }
    if (llGetUnixTime() > llList2Integer(gBrowserExp, seat))
    {
        failPend("token expired");
        return;
    }
    sendJsonp(gPendHttp, gPendCb, replyStatus());
    clearPend();
}

handleSetFamily(key id, string cb, string uid, string p)
{
    if (!statusIsIdle())
    {
        sendJsonp(id, cb, statusOut("{\"ok\":false,\"error\":\"table busy\"}"));
        return;
    }
    if (!statusHasUid(uid))
    {
        sendJsonp(id, cb, statusOut("{\"ok\":false,\"error\":\"not seated\"}"));
        return;
    }
    if (gPendHttp != NULL_KEY)
    {
        sendJsonp(id, cb, "{\"ok\":false,\"error\":\"busy\"}");
        return;
    }
    gPendHttp = id;
    gPendCb = cb;
    gPendOp = "set_family";
    toXp("SETFAM|" + cb + "|" + uid + "|" + p, id);
}

handleHttp(key id, string query)
{
    list q = parseQuery(query);
    string action = qget(q, "action");
    string cb = qget(q, "cb");

    if (action == "" || action == "status")
    {
        if (statusIsIdle()) toTable("ENTNEED|0");
        toTable("NEEDSTATUS");
        sendJsonp(id, cb, replyStatus());
        return;
    }
    if (action == "board")
    {
        if (llGetFreeMemory() < 4000)
        {
            sendJsonp(id, cb, "{\"ok\":true,\"board\":\"\"}");
            return;
        }
        sendJsonp(id, cb, "{\"ok\":true,\"board\":\"" + jsonEscape(gBoard) + "\"}");
        return;
    }

    string uid = qget(q, "uid");
    string seat = qget(q, "seat");
    string pname = qget(q, "name");
    string players = qget(q, "players");
    string p = qget(q, "p");

    if (action == "save_house")
    {
        if (uid == "" || (key)uid != llGetOwner())
        {
            sendJsonp(id, cb, "{\"ok\":false,\"error\":\"owner only\"}");
            return;
        }
        if (llStringLength(p) < 8 || llStringLength(p) > 200)
        {
            sendJsonp(id, cb, "{\"ok\":false,\"error\":\"bad house payload\"}");
            return;
        }
        if (llGetSubString(p, 0, 1) != "v1")
        {
            sendJsonp(id, cb, "{\"ok\":false,\"error\":\"bad house version\"}");
            return;
        }
        llLinksetDataWrite("cn.hf", p);
        refreshReply();
        sendJsonp(id, cb, statusOut("{\"ok\":true}"));
        return;
    }

    if (action == "set_family")
    {
        handleSetFamily(id, cb, uid, p);
        return;
    }

    if (action == "refresh_entitlements")
    {
        if (gPendHttp != NULL_KEY)
        {
            sendJsonp(id, cb, "{\"ok\":false,\"error\":\"busy\"}");
            return;
        }
        gPendHttp = id;
        gPendCb = cb;
        gPendOp = "refresh_ent";
        toXp("REFRESH|" + cb, id);
        return;
    }

    if (action == "mint_browser" || action == "claim_browser")
    {
        if (gPendHttp != NULL_KEY)
        {
            sendJsonp(id, cb, "{\"ok\":false,\"error\":\"busy\"}");
            return;
        }
        if (uid == "")
        {
            sendJsonp(id, cb, "{\"ok\":false,\"error\":\"uid required\"}");
            return;
        }
        gPendHttp = id;
        gPendCb = cb;
        gPendOp = action;
        gPendUid = (key)uid;
        gPendToken = p;
        toTable("BGATE|" + action + "|" + uid + "|" + seat);
        return;
    }

    p = llDumpList2String(llParseStringKeepNulls(p, ["|"], []), "%7C");
    toTable("REQ|" + (string)id + "|" + cb + "|" + action + "|" + uid + "|" + seat + "|" + pname + "|" + players + "|" + p);
}

default
{
    state_entry()
    {
        initBrowser();
        clearPend();
        requestCap();
        refreshReply();
        llSetTimerEvent(CAP_RETRY_SEC);
        llSleep(0.1);
        llOwnerSay("Parlor HTTP ready. Free=" + (string)llGetFreeMemory());
    }

    on_rez(integer p)
    {
        llResetScript();
    }

    changed(integer change)
    {
        if (change & CHANGED_REGION_START) requestCap();
        if (change & CHANGED_OWNER)
        {
            llLinksetDataWrite(LSD_ENT, "");
            llLinksetDataWrite(LSD_ENTO, "");
            llOwnerSay("Parlor: owner changed — reloading registrations for new owner.");
            llResetScript();
        }
    }

    link_message(integer sender, integer num, string str, key id)
    {
        if (num == XP_CMD)
        {
            if (str == "XPREF|")
            {
                refreshReply();
                return;
            }
            if (llGetSubString(str, 0, 6) == "XPDONE|")
            {
                list p = llParseStringKeepNulls(str, ["|"], []);
                string err = "";
                if (llGetListLength(p) > 2) err = llList2String(p, 2);
                if (gPendHttp == NULL_KEY) return;
                if (err != "") sendJsonp(gPendHttp, gPendCb, statusOut("{\"ok\":false,\"error\":\"" + jsonEscape(err) + "\"}"));
                else
                {
                    refreshReply();
                    sendJsonp(gPendHttp, gPendCb, gReply);
                }
                clearPend();
            }
            return;
        }
        if (num != HTTP_CMD) return;
        if (str == "NEEDCAP")
        {
            if (gCapUrl != "") toTable("CAP|" + gCapUrl);
            else requestCap();
            return;
        }
        if (llGetSubString(str, 0, 4) == "RESP|")
        {
            string rest = llGetSubString(str, 5, -1);
            integer bar = llSubStringIndex(rest, "|");
            if (bar < 0) return;
            string cb = llGetSubString(rest, 0, bar - 1);
            string body = llGetSubString(rest, bar + 1, -1);
            if (llGetSubString(body, 0, 0) == "{")
            {
                sendJsonp(id, cb, statusOut(body));
                return;
            }
            if (body != "") gPipe = body;
            refreshReply();
            sendJsonp(id, cb, gReply);
            return;
        }
        if (llGetSubString(str, 0, 6) == "STATUS|")
        {
            string body = llGetSubString(str, 7, -1);
            if (body != "")
            {
                gPipe = body;
                refreshReply();
            }
            return;
        }
        if (llGetSubString(str, 0, 5) == "BOARD|")
        {
            takeBoardChunk(str);
            return;
        }
        if (llGetSubString(str, 0, 4) == "BCLR|")
        {
            clearBoard();
            return;
        }
        if (llGetSubString(str, 0, 6) == "BCLEAR|")
        {
            string rest = llGetSubString(str, 7, -1);
            if (rest == "") clearAllBrowser();
            else clearBrowserSeat((integer)rest);
            return;
        }
        if (llGetSubString(str, 0, 7) == "BGATEOK|")
        {
            list gp = llParseStringKeepNulls(str, ["|"], []);
            string op = llList2String(gp, 1);
            integer seat = (integer)llList2String(gp, 2);
            if (gPendHttp == NULL_KEY) return;
            if (op == "mint_browser") finishMint(seat);
            else if (op == "claim_browser") finishClaim(seat);
            else failPend("bad gate op");
            return;
        }
        if (llGetSubString(str, 0, 9) == "BGATEFAIL|")
        {
            failPend(llGetSubString(str, 10, -1));
        }
    }

    http_request(key id, string method, string body)
    {
        if (method == URL_REQUEST_GRANTED)
        {
            gCapUrl = body;
            gCapRetry = 0;
            toTable("CAP|" + gCapUrl);
            return;
        }
        if (method == URL_REQUEST_DENIED)
        {
            gCapUrl = "";
            gCapRetry++;
            return;
        }
        string query = llGetHTTPHeader(id, "x-query-string");
        if (query == "" && llSubStringIndex(body, "action=") == 0) query = body;
        handleHttp(id, query);
    }

    timer()
    {
        if (gCapUrl == "" && gCapRetry < 8) requestCap();
    }
}
