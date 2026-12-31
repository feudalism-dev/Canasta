// Parlor scoreboard CORE — hears finished matches, stores the boards, handles admin edits.
// Linkset: root = frame (this + Canasta_Scoreboard_Http.lsl), child "screen", gear Admin.
// Compile: Mono + Experience. HTTP/MoAP lives in Canasta_Scoreboard_Http.lsl.
//
// Tables shout on SCORE_CH:
//   CN_SCORE|<game>|<uuid>|<name>|<score>      high-score boards (best single score)
//   CN_WIN|<game>|<uuid>|<name>|<unix time>    win boards (matches won)
// Rows are uid~name~score, or uid~name~wins~time, joined by ^ and sorted highest first.
// Linkset Data: l<game><period> = this parlor, n<game><period> = copy of the network top 10.

integer SCORE_CH = -18475021;
integer ADMIN_CMD = 93001;
integer ADMIN_RSP = 93002;
integer HTTP_CMD = 93004;
integer VIEW_CMD = 93005;
float TIMER_SEC = 12.0;

// Letters match src/sl/scoresApi.ts. WIN_GAMES rank matches won; the rest rank high scores.
string GAMES = "chsbymrtiopwfvgxdka";
string WIN_GAMES = "rtiopwfvgxdka";
string PERIODS = "wml";

// Win boards keep more rows than they show, so new players can build up wins.
integer SHOW_ROWS = 10;
integer LOCAL_WIN_ROWS = 20;
integer NET_WIN_ROWS = 40;

integer QSTRIDE = 5;
integer QMAX = 36;
integer LOST_SEC = 45;
integer HOLD_SEC = 30;

// Network writes waiting: op (kind + game + period), uid, name, value, time.
list gWriteQ = [];
// Network reads waiting: game + period.
list gReadQ = [];
integer gSweepAt = 0;
integer gSweepLeft = 0;

// The one Experience request in flight.
string gOp = "";
string gInUid = "";
string gInName = "";
integer gInValue = 0;
integer gInTime = 0;
string gXpKey = "";
string gMerged = "";
integer gXpStep = 0;
key gXpReq = NULL_KEY;
integer gXpSentAt = 0;
integer gXpHoldUntil = 0;

integer gXpSaid = FALSE;
integer gXpReport = FALSE;
string gViewGame = "c";
integer gViewReadAt = 0;

string cleanName(string s)
{
    s = llDumpList2String(llParseStringKeepNulls(s, ["~", "^", "|", ",", "\""], []), " ");
    s = llStringTrim(s, STRING_TRIM);
    if (llStringLength(s) > 18) s = llGetSubString(s, 0, 17);
    if (s == "") s = "Player";
    return s;
}

// One known board letter, or "" when the game is not one of ours.
string knownGame(string g)
{
    g = llToLower(llStringTrim(g, STRING_TRIM));
    if (llStringLength(g) != 1) return "";
    if (llSubStringIndex(GAMES, g) < 0) return "";
    return g;
}

integer isWins(string game)
{
    return (llSubStringIndex(WIN_GAMES, game) >= 0);
}

string weekId()
{
    return "w" + (string)((llGetUnixTime() / 86400 + 3) / 7);
}

string monthId()
{
    return llGetSubString(llGetTimestamp(), 0, 6);
}

string xpKey(string game, string period)
{
    if (period == "w") return "cn.sc." + game + ".w." + weekId();
    if (period == "m") return "cn.sc." + game + ".m." + monthId();
    return "cn.sc." + game + ".l";
}

integer hasXp()
{
    return (llGetListLength(llGetExperienceDetails(NULL_KEY)) > 0);
}

integer rowValue(string row)
{
    return (integer)llList2String(llParseStringKeepNulls(row, ["~"], []), 2);
}

string topRows(string packed)
{
    list rows = llParseString2List(packed, ["^"], []);
    if (llGetListLength(rows) <= SHOW_ROWS) return packed;
    return llDumpList2String(llList2List(rows, 0, SHOW_ROWS - 1), "^");
}

// mode: 0 = a finished match, 1 = admin set, 2 = remove
string mutatePacked(string packed, string game, string uid, string nm, integer value, integer when, integer mode, integer cap)
{
    if (uid == "" || uid == (string)NULL_KEY) return packed;
    integer wins = isWins(game);
    list rows = llParseString2List(packed, ["^"], []);
    integer n = llGetListLength(rows);
    integer at = -1;
    integer i;
    for (i = 0; i < n && at < 0; i++)
    {
        if (llSubStringIndex(llList2String(rows, i), uid + "~") == 0) at = i;
    }
    if (mode == 2)
    {
        if (at < 0) return packed;
        return llDumpList2String(llDeleteSubList(rows, at, at), "^");
    }
    if (at >= 0)
    {
        list was = llParseStringKeepNulls(llList2String(rows, at), ["~"], []);
        integer old = (integer)llList2String(was, 2);
        if (mode == 0 && wins)
        {
            // Several scoreboards can hear one shout and share the network board: count it once.
            if (when <= (integer)llList2String(was, 3)) return packed;
            value = old + value;
        }
        else if (mode == 0 && old >= value)
        {
            return llDumpList2String(llListReplaceList(rows, [uid + "~" + nm + "~" + (string)old], at, at), "^");
        }
        rows = llDeleteSubList(rows, at, at);
        n -= 1;
    }
    string row = uid + "~" + nm + "~" + (string)value;
    if (wins) row += "~" + (string)when;
    integer pos = 0;
    while (pos < n && rowValue(llList2String(rows, pos)) >= value) pos++;
    if (pos >= cap)
    {
        // Full board: a high score that low is out, but a new winner replaces the last row.
        if (!wins) return llDumpList2String(llList2List(rows, 0, cap - 1), "^");
        pos = cap - 1;
        rows = llList2List(rows, 0, cap - 2);
    }
    rows = llListInsertList(rows, [row], pos);
    if (llGetListLength(rows) > cap) rows = llList2List(rows, 0, cap - 1);
    string out = llDumpList2String(rows, "^");
    // Experience values stop at 4095 bytes, and names can use several bytes a letter.
    while (llStringLength(llStringToBase64(out)) > 5200 && llGetListLength(rows) > 2)
    {
        integer drop = llGetListLength(rows) - 1;
        if (drop == pos) drop -= 1;
        if (drop < pos) pos -= 1;
        rows = llDeleteSubList(rows, drop, drop);
        out = llDumpList2String(rows, "^");
    }
    return out;
}

integer localCap(string game)
{
    if (isWins(game)) return LOCAL_WIN_ROWS;
    return SHOW_ROWS;
}

integer netCap(string game)
{
    if (isWins(game)) return NET_WIN_ROWS;
    return SHOW_ROWS;
}

// Start new weekly and monthly boards. Every game's old one goes at once.
integer rotateBoards()
{
    string wk = weekId();
    string mk = monthId();
    if (llLinksetDataRead("lwk") != wk)
    {
        llLinksetDataDeleteFound("^[ln].w$", "");
        llLinksetDataWrite("lwk", wk);
    }
    if (llLinksetDataRead("lmk") != mk)
    {
        llLinksetDataDeleteFound("^[ln].m$", "");
        llLinksetDataWrite("lmk", mk);
    }
    return TRUE;
}

integer countPacked(string packed)
{
    return llGetListLength(llParseString2List(packed, ["^"], []));
}

integer reportXpCaches()
{
    string s = "Scoreboard network rows (week/month/lifetime):";
    integer i;
    integer n = llStringLength(GAMES);
    for (i = 0; i < n; i++)
    {
        string g = llGetSubString(GAMES, i, i);
        s += " " + g + "=" + (string)countPacked(llLinksetDataRead("n" + g + "w"))
            + "/" + (string)countPacked(llLinksetDataRead("n" + g + "m"))
            + "/" + (string)countPacked(llLinksetDataRead("n" + g + "l"));
    }
    llOwnerSay(s + " Free=" + (string)llGetFreeMemory());
    return TRUE;
}

integer queueWrite(string op, string uid, string nm, integer value, integer when)
{
    if (!hasXp()) return FALSE;
    gWriteQ += [op, uid, nm, value, when];
    // Oldest go first if the network has been out of reach for a long time.
    if (llGetListLength(gWriteQ) > QMAX * QSTRIDE) gWriteQ = llDeleteSubList(gWriteQ, 0, QSTRIDE - 1);
    return TRUE;
}

integer queueRead(string board)
{
    if (llListFindList(gReadQ, [board]) < 0) gReadQ += [board];
    return TRUE;
}

integer queueView()
{
    gViewReadAt = llGetUnixTime();
    queueRead(gViewGame + "w");
    queueRead(gViewGame + "m");
    queueRead(gViewGame + "l");
    return TRUE;
}

integer sweepAll()
{
    gSweepLeft = llStringLength(GAMES) * 3;
    return TRUE;
}

// Writes first, then the board someone is looking at, then the rest in turn.
integer pickOp()
{
    gXpStep = 0;
    gMerged = "";
    if (llGetListLength(gWriteQ) >= QSTRIDE)
    {
        gOp = llList2String(gWriteQ, 0);
        gInUid = llList2String(gWriteQ, 1);
        gInName = llList2String(gWriteQ, 2);
        gInValue = llList2Integer(gWriteQ, 3);
        gInTime = llList2Integer(gWriteQ, 4);
        gWriteQ = llDeleteSubList(gWriteQ, 0, QSTRIDE - 1);
        return TRUE;
    }
    if (llGetListLength(gReadQ) > 0)
    {
        gOp = "R" + llList2String(gReadQ, 0);
        gReadQ = llDeleteSubList(gReadQ, 0, 0);
        return TRUE;
    }
    if (gSweepLeft > 0)
    {
        integer g = gSweepAt / 3;
        integer p = gSweepAt % 3;
        gOp = "R" + llGetSubString(GAMES, g, g) + llGetSubString(PERIODS, p, p);
        gSweepAt = (gSweepAt + 1) % (llStringLength(GAMES) * 3);
        gSweepLeft -= 1;
        return TRUE;
    }
    gOp = "";
    return FALSE;
}

integer kickXp()
{
    if (!hasXp())
    {
        gWriteQ = [];
        gReadQ = [];
        gSweepLeft = 0;
        if (!gXpSaid)
        {
            gXpSaid = TRUE;
            llOwnerSay("Scoreboard: compile the core script with your Experience for network scores.");
        }
        gXpReport = FALSE;
        return FALSE;
    }
    if (gXpReq != NULL_KEY)
    {
        if (llGetUnixTime() - gXpSentAt < LOST_SEC) return FALSE;
        // No answer came back. Writes are safe to repeat.
        gXpReq = NULL_KEY;
        if (llGetSubString(gOp, 0, 0) != "R") queueWrite(gOp, gInUid, gInName, gInValue, gInTime);
    }
    if (llGetUnixTime() < gXpHoldUntil) return FALSE;
    if (!pickOp())
    {
        if (gXpReport)
        {
            gXpReport = FALSE;
            reportXpCaches();
        }
        return FALSE;
    }
    gXpKey = xpKey(llGetSubString(gOp, 1, 1), llGetSubString(gOp, 2, 2));
    gXpSentAt = llGetUnixTime();
    if (llGetSubString(gOp, 0, 0) == "Z") gXpReq = llDeleteKeyValue(gXpKey);
    else gXpReq = llReadKeyValue(gXpKey);
    return TRUE;
}

integer ingest(string game, string uid, string nm, integer value, integer when)
{
    rotateBoards();
    nm = cleanName(nm);
    integer i;
    for (i = 0; i < 3; i++)
    {
        string board = game + llGetSubString(PERIODS, i, i);
        llLinksetDataWrite("l" + board,
            mutatePacked(llLinksetDataRead("l" + board), game, uid, nm, value, when, 0, localCap(game)));
        queueWrite("M" + board, uid, nm, value, when);
    }
    kickXp();
    return TRUE;
}

integer takeShout(string msg)
{
    list parts = llParseStringKeepNulls(msg, ["|"], []);
    if (llGetListLength(parts) < 5) return FALSE;
    string kind = llList2String(parts, 0);
    string game = knownGame(llList2String(parts, 1));
    if (game == "") return FALSE;
    string uid = llList2String(parts, 2);
    string nm = llList2String(parts, 3);
    integer value = (integer)llList2String(parts, 4);
    if (nm == "") return FALSE;
    if (uid == "") uid = llToLower(cleanName(nm));
    integer now = llGetUnixTime();
    if (kind == "CN_SCORE" && !isWins(game)) return ingest(game, uid, nm, value, now);
    if (kind == "CN_WIN" && isWins(game))
    {
        if (value <= 0 || value > now + 60) value = now;
        return ingest(game, uid, nm, 1, value);
    }
    return FALSE;
}

integer adminEdit(string op, string scope, string game, string period, string uid, string nm, integer value)
{
    string ps = period;
    if (period == "a") ps = PERIODS;
    integer now = llGetUnixTime();
    integer i;
    integer n = llStringLength(ps);
    for (i = 0; i < n; i++)
    {
        string board = game + llGetSubString(ps, i, i);
        if (scope == "N") queueWrite(op + board, uid, nm, value, now);
        else if (op == "Z") llLinksetDataDelete("l" + board);
        else
        {
            integer mode = 1;
            if (op == "D") mode = 2;
            llLinksetDataWrite("l" + board,
                mutatePacked(llLinksetDataRead("l" + board), game, uid, nm, value, now, mode, localCap(game)));
        }
    }
    if (scope == "N") kickXp();
    return TRUE;
}

integer handleAdmin(string str, key av)
{
    list p = llParseStringKeepNulls(str, ["|"], []);
    string cmd = llList2String(p, 0);
    if (cmd == "REFRESH")
    {
        gXpReport = TRUE;
        gXpHoldUntil = 0;
        sweepAll();
        kickXp();
        llMessageLinked(LINK_SET, HTTP_CMD, "REFRESH", av);
        llMessageLinked(LINK_SET, ADMIN_RSP, "OK|refresh", av);
        return TRUE;
    }
    string scope = llList2String(p, 1);
    string game = knownGame(llList2String(p, 2));
    string period = llList2String(p, 3);
    if (game == "" || llSubStringIndex(PERIODS + "a", period) < 0) return FALSE;
    rotateBoards();
    if (cmd == "LIST")
    {
        if (period == "a") period = "l";
        string store = "l";
        if (scope == "N") store = "n";
        llMessageLinked(LINK_SET, ADMIN_RSP, "LIST|" + llLinksetDataRead(store + game + period), av);
        return TRUE;
    }
    if (cmd == "CLEAR")
    {
        adminEdit("Z", scope, game, period, "", "", 0);
        llMessageLinked(LINK_SET, ADMIN_RSP, "OK|clear", av);
        return TRUE;
    }
    if (cmd == "REMOVE")
    {
        adminEdit("D", scope, game, period, llList2String(p, 4), "", 0);
        llMessageLinked(LINK_SET, ADMIN_RSP, "OK|remove", av);
        return TRUE;
    }
    if (cmd == "FORCE")
    {
        string uid = llList2String(p, 5);
        string nm = cleanName(llDumpList2String(llList2List(p, 6, -1), " "));
        if (uid == "") uid = llToLower(nm);
        adminEdit("F", scope, game, period, uid, nm, (integer)llList2String(p, 4));
        llMessageLinked(LINK_SET, ADMIN_RSP, "OK|set", av);
        return TRUE;
    }
    return FALSE;
}

integer finishOp()
{
    gOp = "";
    gXpStep = 0;
    gMerged = "";
    return kickXp();
}

// Try this write again later, and give the network a rest.
integer retryOp()
{
    if (llGetSubString(gOp, 0, 0) != "R") queueWrite(gOp, gInUid, gInName, gInValue, gInTime);
    gXpHoldUntil = llGetUnixTime() + HOLD_SEC;
    return finishOp();
}

integer handleXp(string data)
{
    // "1,<value>" or "0,<error>". The value has commas only if someone else wrote it.
    integer ok = (llGetSubString(data, 0, 0) == "1");
    string rest = "";
    integer comma = llSubStringIndex(data, ",");
    if (comma >= 0 && comma < llStringLength(data) - 1) rest = llGetSubString(data, comma + 1, -1);
    integer missing = FALSE;
    if (!ok && (integer)rest == XP_ERROR_KEY_NOT_FOUND) missing = TRUE;
    string kind = llGetSubString(gOp, 0, 0);
    string game = llGetSubString(gOp, 1, 1);
    string period = llGetSubString(gOp, 2, 2);
    string cache = "n" + game + period;
    if (!ok && !missing) return retryOp();
    // The row list vanished between reading and saving it.
    if (missing && gXpStep == 1 && gMerged != "") return retryOp();
    if (kind == "Z" || (kind == "R" && missing))
    {
        llLinksetDataDelete(cache);
        return finishOp();
    }
    if (kind == "R")
    {
        llLinksetDataWrite(cache, topRows(rest));
        return finishOp();
    }
    if (gXpStep == 0)
    {
        if (missing) rest = "";
        integer mode = 0;
        if (kind == "F") mode = 1;
        if (kind == "D") mode = 2;
        gMerged = mutatePacked(rest, game, gInUid, gInName, gInValue, gInTime, mode, netCap(game));
        if (gMerged != rest)
        {
            gXpStep = 1;
            gXpSentAt = llGetUnixTime();
            if (gMerged == "") gXpReq = llDeleteKeyValue(gXpKey);
            else if (missing) gXpReq = llCreateKeyValue(gXpKey, gMerged);
            else gXpReq = llUpdateKeyValue(gXpKey, gMerged, TRUE, rest);
            return TRUE;
        }
    }
    llLinksetDataWrite(cache, topRows(gMerged));
    return finishOp();
}

default
{
    state_entry()
    {
        rotateBoards();
        llListen(SCORE_CH, "", NULL_KEY, "");
        gXpReport = TRUE;
        sweepAll();
        kickXp();
        llSetTimerEvent(TIMER_SEC);
        llOwnerSay("Scoreboard core ready for " + (string)llStringLength(GAMES) + " boards. Free="
            + (string)llGetFreeMemory() + ". It also needs Canasta_Scoreboard_Http.lsl on this frame.");
    }

    on_rez(integer p)
    {
        llResetScript();
    }

    timer()
    {
        rotateBoards();
        if (gSweepLeft == 0 && llGetListLength(gReadQ) == 0)
        {
            queueView();
            gSweepLeft = 3;
        }
        kickXp();
    }

    listen(integer ch, string name, key id, string msg)
    {
        if (ch == SCORE_CH) takeShout(msg);
    }

    link_message(integer sender, integer num, string str, key id)
    {
        if (num == ADMIN_CMD)
        {
            handleAdmin(str, id);
            return;
        }
        if (num != VIEW_CMD) return;
        string game = knownGame(str);
        if (game == "") return;
        if (game == gViewGame && llGetUnixTime() - gViewReadAt < 10) return;
        gViewGame = game;
        queueView();
        kickXp();
    }

    dataserver(key query, string data)
    {
        if (query != gXpReq) return;
        gXpReq = NULL_KEY;
        handleXp(data);
    }
}
