// Parlor Hub — seats, HUD rez, and sit/stand.
// Same prim as Parlor_Lock.lsl, Parlor_Http.lsl, and Parlor_Xp.lsl.
// Compile: Mono. Game locks live in Parlor_Lock so this script keeps heap room.
// See Docs/PLAN_PARLOR_HUB.md

integer AVSITTER_STAND = 90065;
integer AVSITTER_SITTER = 90070;
string HUD_OBJECT_NAME = "Parlor HUD";
integer DISPLAY_CMD_CAP = 91005;
integer DISPLAY_CMD_MEDIA = 91008;
integer HTTP_CMD = 92001;
integer LOCK_CMD = 92003;
string LSD_FAM = "cn.fam";
string LSD_SEATS = "cn.seats";
integer MAX_SEATS = 4;

list gSeatAv = [];
list gHudObj = [];
list gSeatName = [];
list gActive = [];
string gCapUrl = "";
string gFamily = "";
list gRezQueue = [];
list gHudReadyQueue = [];
integer gHudReadyTries = 0;
integer gRezWaitFrom = 0;

integer tableChannel()
{
    return (integer)("0x" + llGetSubString((string)llGetKey(), 0, 7)) * -1;
}

integer commandChannel(key av)
{
    return (integer)("0x" + llGetSubString((string)av, -8, -1)) * -1;
}

string scrub(string s)
{
    s = llDumpList2String(llParseStringKeepNulls(s, ["|"], []), " ");
    s = llDumpList2String(llParseStringKeepNulls(s, ["^"], []), " ");
    return llDumpList2String(llParseStringKeepNulls(s, ["~"], []), " ");
}

string hudObjectName()
{
    integer n;
    integer i;
    string nm;
    if (llGetInventoryType(HUD_OBJECT_NAME) == INVENTORY_OBJECT) return HUD_OBJECT_NAME;
    n = llGetInventoryNumber(INVENTORY_OBJECT);
    if (n == 1) return llGetInventoryName(INVENTORY_OBJECT, 0);
    for (i = 0; i < n; i++)
    {
        nm = llGetInventoryName(INVENTORY_OBJECT, i);
        if (llSubStringIndex(llToLower(nm), "hud") >= 0) return nm;
    }
    return HUD_OBJECT_NAME;
}

initSeats()
{
    gSeatAv = [NULL_KEY, NULL_KEY, NULL_KEY, NULL_KEY];
    gSeatName = ["", "", "", ""];
    gActive = [FALSE, FALSE, FALSE, FALSE];
    gHudObj = [NULL_KEY, NULL_KEY, NULL_KEY, NULL_KEY];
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

publishSeats()
{
    string s = "";
    integer i;
    for (i = 0; i < MAX_SEATS; i++)
    {
        if (i) s += "^";
        key av = llList2Key(gSeatAv, i);
        if (av != NULL_KEY)
        {
            s += (string)av + "~" + (string)llList2Integer(gActive, i) + "~" + scrub(llList2String(gSeatName, i));
        }
        else s += "~~";
    }
    llLinksetDataWrite(LSD_SEATS, s);
}

toLock(string msg)
{
    llMessageLinked(LINK_THIS, LOCK_CMD, msg, NULL_KEY);
}

setDisplayMedia(integer on)
{
    if (on) llMessageLinked(LINK_SET, DISPLAY_CMD_MEDIA, "1", NULL_KEY);
    else llMessageLinked(LINK_SET, DISPLAY_CMD_MEDIA, "0", NULL_KEY);
}

sendHudDetach(key av, integer seat)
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
}

string sendReady(key av, integer seat)
{
    if (av == NULL_KEY || seat < 0 || seat >= MAX_SEATS) return "";
    string msg = "CN_READY|" + (string)llGetKey() + "|" + (string)seat + "|"
        + (string)av + "|" + gCapUrl + "|" + scrub(llList2String(gSeatName, seat)) + "|" + gFamily;
    llRegionSayTo(av, commandChannel(av), msg);
    return msg;
}

rezHudFor(key av, integer seat)
{
    if (av == NULL_KEY || seat < 0 || seat >= MAX_SEATS) return;
    string hudName = hudObjectName();
    if (llGetInventoryType(hudName) != INVENTORY_OBJECT)
    {
        llRegionSayTo(av, 0, "HUD object missing from table inventory.");
        llOwnerSay("Put Parlor HUD in the table inventory.");
        return;
    }
    integer ch = commandChannel(av);
    llRezObject(hudName, llGetPos() + <0.0, 0.0, 1.5>, ZERO_VECTOR, ZERO_ROTATION, ch);
    gRezQueue += [ch, av, seat];
    gRezWaitFrom = llGetUnixTime();
}

announceAllSeated()
{
    integer i;
    for (i = 0; i < MAX_SEATS; i++)
    {
        key av = llList2Key(gSeatAv, i);
        if (av != NULL_KEY) sendReady(av, i);
    }
}

clearSeatRoster(integer seat)
{
    if (seat < 0 || seat >= MAX_SEATS) return;
    gSeatAv = llListReplaceList(gSeatAv, [NULL_KEY], seat, seat);
    gSeatName = llListReplaceList(gSeatName, [""], seat, seat);
    gActive = llListReplaceList(gActive, [FALSE], seat, seat);
    gHudObj = llListReplaceList(gHudObj, [NULL_KEY], seat, seat);
    publishSeats();
}

dropSeat(integer seat)
{
    if (seat < 0 || seat >= MAX_SEATS) return;
    key av = llList2Key(gSeatAv, seat);
    if (av != NULL_KEY) sendHudDetach(av, seat);
    clearSeatRoster(seat);
    if (seatedCount() == 0) setDisplayMedia(FALSE);
}

onSit(key av, integer seat)
{
    if (seat < 0 || seat >= MAX_SEATS)
    {
        llRegionSayTo(av, 0, "Invalid seat.");
        return;
    }
    integer prev = seatOf(av);
    key old = llList2Key(gSeatAv, seat);
    if (prev == seat && old == av)
    {
        sendReady(av, seat);
        if (llList2Key(gHudObj, seat) == NULL_KEY) rezHudFor(av, seat);
        setDisplayMedia(TRUE);
        toLock("SIT|" + (string)seat + "|" + (string)av);
        return;
    }
    if (prev >= 0 && prev != seat)
    {
        toLock("LEAVE|" + (string)prev + "|" + (string)av);
        dropSeat(prev);
    }
    if (old != NULL_KEY && old != av)
    {
        toLock("LEAVE|" + (string)seat + "|" + (string)old);
        dropSeat(seat);
    }
    string nm = llGetDisplayName(av);
    if (nm == "") nm = llKey2Name(av);
    gSeatAv = llListReplaceList(gSeatAv, [av], seat, seat);
    gSeatName = llListReplaceList(gSeatName, [nm], seat, seat);
    gActive = llListReplaceList(gActive, [FALSE], seat, seat);
    publishSeats();
    if (gCapUrl == "") llMessageLinked(LINK_THIS, HTTP_CMD, "NEEDCAP", NULL_KEY);
    rezHudFor(av, seat);
    llRegionSayTo(av, 0, "HUD attaching…");
    setDisplayMedia(TRUE);
    toLock("SIT|" + (string)seat + "|" + (string)av);
}

onStand(key av, string str)
{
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
    toLock("STAND|" + (string)seat + "|" + (string)av);
}

default
{
    state_entry()
    {
        initSeats();
        publishSeats();
        toLock("RESET");
        gFamily = llLinksetDataRead(LSD_FAM);
        llListen(tableChannel(), "", NULL_KEY, "");
        llSetTimerEvent(2.0);
        llMessageLinked(LINK_THIS, HTTP_CMD, "NEEDCAP", NULL_KEY);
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
            gFamily = "";
            llLinksetDataWrite(LSD_FAM, "");
            llResetScript();
        }
    }

    link_message(integer sender, integer num, string str, key id)
    {
        if (num == LOCK_CMD)
        {
            if (llGetSubString(str, 0, 4) == "DROP|")
            {
                dropSeat((integer)llGetSubString(str, 5, -1));
                return;
            }
            if (llGetSubString(str, 0, 6) == "ACTIVE|")
            {
                list p = llParseStringKeepNulls(str, ["|"], []);
                integer seat = (integer)llList2String(p, 1);
                if (seat < 0 || seat >= MAX_SEATS) return;
                if (llList2Key(gSeatAv, seat) == NULL_KEY) return;
                if (llList2String(p, 3) != "")
                {
                    gSeatName = llListReplaceList(gSeatName, [llList2String(p, 3)], seat, seat);
                }
                gActive = llListReplaceList(gActive, [(integer)llList2String(p, 2)], seat, seat);
                publishSeats();
                return;
            }
            if (llGetSubString(str, 0, 5) == "NAMES|")
            {
                list bp = llParseStringKeepNulls(str, ["|"], []);
                integer i;
                for (i = 0; i < MAX_SEATS; i++)
                {
                    string nm = "";
                    if (i + 1 < llGetListLength(bp)) nm = llStringTrim(llList2String(bp, i + 1), STRING_TRIM);
                    if (nm != "") gSeatName = llListReplaceList(gSeatName, [nm], i, i);
                }
                publishSeats();
            }
            return;
        }
        if (num == HTTP_CMD)
        {
            if (llGetSubString(str, 0, 3) == "CAP|")
            {
                gCapUrl = llGetSubString(str, 4, -1);
                if (gCapUrl != "") llMessageLinked(LINK_SET, DISPLAY_CMD_CAP, gCapUrl, NULL_KEY);
                announceAllSeated();
                return;
            }
            if (llGetSubString(str, 0, 6) == "FAMSET|")
            {
                gFamily = llGetSubString(str, 7, -1);
                announceAllSeated();
            }
            return;
        }
        if (num == AVSITTER_SITTER)
        {
            onSit(id, (integer)str);
            return;
        }
        if (num == AVSITTER_STAND) onStand(id, str);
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
        if (wasEmpty)
        {
            gHudReadyTries = 0;
            llSetTimerEvent(0.6);
        }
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
        if (llGetListLength(gRezQueue) >= 3 && gRezWaitFrom > 0)
        {
            if (llGetUnixTime() - gRezWaitFrom >= 8)
            {
                key missed = llList2Key(gRezQueue, 1);
                gRezQueue = llDeleteSubList(gRezQueue, 0, 2);
                gRezWaitFrom = 0;
                if (missed != NULL_KEY)
                {
                    llRegionSayTo(missed, 0, "HUD did not rez. Stand and sit again.");
                }
            }
        }
        if (llGetListLength(gHudReadyQueue) >= 3)
        {
            integer i = 0;
            while (i + 2 < llGetListLength(gHudReadyQueue))
            {
                key hudId = llList2Key(gHudReadyQueue, i);
                integer ch = llList2Integer(gHudReadyQueue, i + 1);
                string msg = llList2String(gHudReadyQueue, i + 2);
                llRegionSayTo(hudId, ch, msg);
                i += 3;
            }
            gHudReadyTries++;
            if (gHudReadyTries < 8)
            {
                llSetTimerEvent(0.75);
                return;
            }
            gHudReadyQueue = [];
            gHudReadyTries = 0;
        }
        llSetTimerEvent(2.0);
    }
}
