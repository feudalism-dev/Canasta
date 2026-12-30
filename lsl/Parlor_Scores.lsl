// Parlor Hub — tells a nearby (unlinked) scoreboard who scored or won.
// Drop in the hub table linkset (root is fine). Compile: Mono.
// The HUD works out the result and sends it once per match:
//   RESULT|<game letter>|<s or w>|<id>|<seat>:<value>,<seat>:<value>
//   s = high scores, w = matches won against other people.
// Channel SCORE_CH must match Canasta_Scoreboard.lsl.
// See Docs/SCOREBOARD.md

integer DISPLAY_CMD_EVENT = 91001;
integer DISPLAY_CMD_START = 91002;
integer DISPLAY_CMD_RESET = 91003;

integer SCORE_CH = -18475021;
integer MAX_SEATS = 4;

list gName = [];
list gAv = [];
string gLastResult = "";

string cleanName(string s)
{
    s = llDumpList2String(llParseStringKeepNulls(s, ["\""], []), "'");
    s = llDumpList2String(llParseStringKeepNulls(s, ["|"], []), " ");
    s = llStringTrim(s, STRING_TRIM);
    if (llStringLength(s) > 24) s = llGetSubString(s, 0, 23);
    if (s == "") s = "Player";
    return s;
}

integer clearSeats()
{
    gName = ["", "", "", ""];
    gAv = [NULL_KEY, NULL_KEY, NULL_KEY, NULL_KEY];
    return TRUE;
}

integer takeNames(list parts, integer startAt)
{
    integer i;
    for (i = 0; i < MAX_SEATS; i++)
    {
        string nm = llStringTrim(llList2String(parts, startAt + i), STRING_TRIM);
        gName = llListReplaceList(gName, [nm], i, i);
    }
    return TRUE;
}

// solo|<players>|<seat>|<4 avatars>|<4 names>   or   match|<4 avatars>|<4 names>
integer handleStart(string payload)
{
    list parts = llParseStringKeepNulls(payload, ["|"], []);
    integer at = 1;
    if (llList2String(parts, 0) == "solo") at = 3;
    clearSeats();
    if (llGetListLength(parts) < at + MAX_SEATS * 2) return FALSE;
    integer i;
    for (i = 0; i < MAX_SEATS; i++)
    {
        string raw = llStringTrim(llList2String(parts, at + i), STRING_TRIM);
        if (raw != "") gAv = llListReplaceList(gAv, [(key)raw], i, i);
    }
    return takeNames(parts, at + MAX_SEATS);
}

string seatName(integer seat, key av)
{
    string nm = llGetDisplayName(av);
    if (nm == "") nm = llKey2Name(av);
    if (nm == "") nm = llList2String(gName, seat);
    return cleanName(nm);
}

integer shoutResult(list parts)
{
    if (llGetListLength(parts) < 5) return FALSE;
    string game = llList2String(parts, 1);
    string kind = llList2String(parts, 2);
    string id = llList2String(parts, 3);
    // The HUD repeats a result when it does not hear back.
    if (id == "" || id == gLastResult) return FALSE;
    gLastResult = id;
    integer now = llGetUnixTime();
    list rows = llCSV2List(llList2String(parts, 4));
    integer i;
    integer n = llGetListLength(rows);
    if (n > MAX_SEATS) n = MAX_SEATS;
    for (i = 0; i < n; i++)
    {
        list row = llParseStringKeepNulls(llList2String(rows, i), [":"], []);
        integer seat = (integer)llList2String(row, 0);
        key av = NULL_KEY;
        if (seat >= 0 && seat < MAX_SEATS) av = llList2Key(gAv, seat);
        if (av != NULL_KEY)
        {
            string who = game + "|" + (string)av + "|" + seatName(seat, av) + "|";
            if (kind == "w") llShout(SCORE_CH, "CN_WIN|" + who + (string)now);
            else llShout(SCORE_CH, "CN_SCORE|" + who + (string)((integer)llList2String(row, 1)));
        }
    }
    return TRUE;
}

default
{
    state_entry()
    {
        clearSeats();
        llOwnerSay("Parlor scores ready: results go to scoreboards within 100 m.");
    }

    on_rez(integer p)
    {
        llResetScript();
    }

    changed(integer change)
    {
        if (change & CHANGED_OWNER) llResetScript();
    }

    link_message(integer sender, integer num, string str, key id)
    {
        if (num == DISPLAY_CMD_RESET)
        {
            clearSeats();
            return;
        }
        if (num == DISPLAY_CMD_START)
        {
            handleStart(str);
            return;
        }
        if (num != DISPLAY_CMD_EVENT) return;
        list parts = llParseStringKeepNulls(str, ["|"], []);
        string kind = llList2String(parts, 0);
        if (kind == "NAMES") takeNames(parts, 1);
        else if (kind == "RESULT") shoutResult(parts);
    }
}
