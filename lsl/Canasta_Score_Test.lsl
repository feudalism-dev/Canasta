// Parlor scoreboard — test shouter (dev tool).
// Drop on ANY nearby prim (not the scoreboard). Compile: Mono.
// Owner or super-user touch → pick a game → shout sample results on SCORE_CH
// so you can try the scoreboard without finishing a real match.
// Stay within 100 m of the scoreboard. Samples also reach the Network boards;
// remove them from the gear menu afterwards.

integer SCORE_CH = -18475021;
key SUPER_USER = "4d4e9fdc-41ae-42c3-bbc9-fc01ce159130";

// Same letters and order as Canasta_Scoreboard.lsl.
string GAMES = "chsbymrtiopwfvgxdka";
string WIN_GAMES = "rtiopwfvgxdka";
list LABELS = ["Canasta", "Hand & Foot", "Samba", "Bolivia", "Yotsy", "Code Master", "Rummy", "Trick Games",
    "Ichi", "Skippo", "Phase It", "RowShamBo", "Battle Fleet", "Warfront", "Greedy", "Hit, Stay",
    "Dominoes & More", "Tile Rummy", "Parcheesi"];
integer PAGE1 = 9;

integer MODE_PAGE1 = 1;
integer MODE_PAGE2 = 2;
integer MODE_ACTION = 3;
integer MODE_SCORE = 4;

integer gDlgH = 0;
integer gDlgCh = 0;
key gDlgAv = NULL_KEY;
integer gDlgMode = 0;
string gGame = "c";

integer canUse(key av)
{
    if (av == NULL_KEY) return FALSE;
    return (av == SUPER_USER || av == llGetOwner());
}

integer isWins(string game)
{
    return (llSubStringIndex(WIN_GAMES, game) >= 0);
}

string gameLabel(string game)
{
    return llList2String(LABELS, llSubStringIndex(GAMES, game));
}

string cleanName(string s)
{
    s = llDumpList2String(llParseStringKeepNulls(s, ["|"], []), " ");
    s = llDumpList2String(llParseStringKeepNulls(s, ["\""], []), "'");
    s = llStringTrim(s, STRING_TRIM);
    if (llStringLength(s) > 24) s = llGetSubString(s, 0, 23);
    if (s == "") s = "Player";
    return s;
}

integer closeDlg()
{
    if (gDlgH) llListenRemove(gDlgH);
    gDlgH = 0;
    gDlgCh = 0;
    gDlgAv = NULL_KEY;
    gDlgMode = 0;
    return TRUE;
}

integer listenFor(key av, integer mode)
{
    if (gDlgH) llListenRemove(gDlgH);
    gDlgAv = av;
    gDlgMode = mode;
    gDlgCh = 0x80000000 | ((integer)llFrand(0x7FFFFF00) + 1);
    gDlgH = llListen(gDlgCh, "", av, "");
    return TRUE;
}

integer showGames(key av, integer page)
{
    listenFor(av, page);
    list btns = llList2List(LABELS, 0, PAGE1 - 1) + ["More", "Cancel"];
    if (page == MODE_PAGE2) btns = llList2List(LABELS, PAGE1, -1) + ["Back", "Cancel"];
    llDialog(av, "Scoreboard test: which game?", btns, gDlgCh);
    return TRUE;
}

integer showAction(key av)
{
    listenFor(av, MODE_ACTION);
    string s = gameLabel(gGame) + " ranks high scores.";
    if (isWins(gGame)) s = gameLabel(gGame) + " ranks matches won. Each shout adds one win.";
    llDialog(av, s, ["Two samples", "As me", "Back", "Cancel"], gDlgCh);
    return TRUE;
}

integer shoutOne(key av, string uid, string nm, integer score)
{
    nm = cleanName(nm);
    string who = gGame + "|" + uid + "|" + nm + "|";
    if (isWins(gGame))
    {
        llShout(SCORE_CH, "CN_WIN|" + who + (string)llGetUnixTime());
        llRegionSayTo(av, 0, "Shouted a " + gameLabel(gGame) + " win for " + nm + ".");
        return TRUE;
    }
    llShout(SCORE_CH, "CN_SCORE|" + who + (string)score);
    llRegionSayTo(av, 0, "Shouted a " + gameLabel(gGame) + " score of " + (string)score + " for " + nm + ".");
    return TRUE;
}

string myName(key av)
{
    string nm = llGetDisplayName(av);
    if (nm == "") nm = llKey2Name(av);
    return nm;
}

integer handleDlg(key av, string msg)
{
    if (msg == "Cancel") return closeDlg();
    if (gDlgMode == MODE_PAGE1 || gDlgMode == MODE_PAGE2)
    {
        if (msg == "More") return showGames(av, MODE_PAGE2);
        if (msg == "Back") return showGames(av, MODE_PAGE1);
        integer i = llListFindList(LABELS, [msg]);
        if (i < 0) return showGames(av, MODE_PAGE1);
        gGame = llGetSubString(GAMES, i, i);
        return showAction(av);
    }
    if (gDlgMode == MODE_ACTION)
    {
        if (msg == "Back") return showGames(av, MODE_PAGE1);
        if (msg == "Two samples")
        {
            shoutOne(av, "test-alice", "Test Alice", 5100);
            shoutOne(av, "test-bob", "Test Bob", 4200);
            return showAction(av);
        }
        if (msg == "As me" && isWins(gGame))
        {
            shoutOne(av, (string)av, myName(av), 1);
            return showAction(av);
        }
        if (msg == "As me")
        {
            listenFor(av, MODE_SCORE);
            llTextBox(av, "Your " + gameLabel(gGame) + " test score:", gDlgCh);
            return TRUE;
        }
        return showAction(av);
    }
    if (gDlgMode == MODE_SCORE)
    {
        shoutOne(av, (string)av, myName(av), (integer)llStringTrim(msg, STRING_TRIM));
        return showAction(av);
    }
    return closeDlg();
}

default
{
    state_entry()
    {
        llOwnerSay("Scoreboard test: touch for the menu.");
    }

    on_rez(integer p)
    {
        llResetScript();
    }

    touch_start(integer n)
    {
        key av = llDetectedKey(0);
        if (!canUse(av))
        {
            llRegionSayTo(av, 0, "Scoreboard test: owner or super-user only.");
            return;
        }
        showGames(av, MODE_PAGE1);
    }

    listen(integer ch, string name, key id, string msg)
    {
        if (ch == gDlgCh && id == gDlgAv) handleDlg(id, msg);
    }
}
