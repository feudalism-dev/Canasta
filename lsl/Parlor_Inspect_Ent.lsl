// Parlor - read-only dump of Experience game lists.
// Rez on your land, compile Mono + the SAME Experience as the tables.
// Does not write or change any key. Touch to run again. Pick it up when done.
// Never ship this with a table.

string XP_FREE = "cn.free";
string XP_PREFIX = "cn.ent.";
integer PAGE = 20;
float REPLY_SEC = 60.0;
float PAUSE_SEC = 30.0;

integer STEP_IDLE = 0;
integer STEP_FREE = 1;
integer STEP_KEYS = 2;
integer STEP_READ = 3;

integer gStep = 0;
key gReq = NULL_KEY;
integer gFirst = 0;
list gTodo = [];
integer gOwners = 0;
integer gFailed = 0;

integer gOk = FALSE;
string gRest = "";

takeReply(string data)
{
    integer comma = llSubStringIndex(data, ",");
    gRest = "";
    if (comma < 0)
    {
        gOk = (integer)data;
        return;
    }
    gOk = (integer)llGetSubString(data, 0, comma - 1);
    if (comma + 1 < llStringLength(data)) gRest = llGetSubString(data, comma + 1, -1);
}

askFree()
{
    gStep = STEP_FREE;
    llSetTimerEvent(REPLY_SEC);
    gReq = llReadKeyValue(XP_FREE);
}

askKeys()
{
    gStep = STEP_KEYS;
    llSetTimerEvent(REPLY_SEC);
    gReq = llKeysKeyValue(gFirst, PAGE);
}

askRead()
{
    gStep = STEP_READ;
    llSetTimerEvent(REPLY_SEC);
    gReq = llReadKeyValue(llList2String(gTodo, 0));
}

finishDump(string problem)
{
    gStep = STEP_IDLE;
    gReq = NULL_KEY;
    gTodo = [];
    llSetTimerEvent(0.0);
    if (problem != "")
    {
        llOwnerSay("Parlor inspect: stopped (" + problem + "). Touch to try again.");
        return;
    }
    llOwnerSay("Parlor inspect: done. Read " + (string)gOwners + " owner lists, "
        + (string)gFailed + " failed. Nothing was changed.");
}

nextOwner()
{
    if (llGetListLength(gTodo) > 0) gTodo = llDeleteSubList(gTodo, 0, 0);
    if (llGetListLength(gTodo) > 0) askRead();
    else askKeys();
}

startDump()
{
    if (llGetListLength(llGetExperienceDetails(NULL_KEY)) == 0)
    {
        llOwnerSay("Parlor inspect: compile this with your parlor Experience, then reset.");
        return;
    }
    gFirst = 0;
    gTodo = [];
    gOwners = 0;
    gFailed = 0;
    llOwnerSay("Parlor inspect: reading shared free list, then every owner list…");
    askFree();
}

handleKeys()
{
    if (!gOk)
    {
        if ((integer)gRest == XP_ERROR_KEY_NOT_FOUND) finishDump("");
        else finishDump(llGetExperienceErrorMessage((integer)gRest));
        return;
    }
    list keys = llParseString2List(gRest, [","], []);
    integer n = llGetListLength(keys);
    if (n == 0)
    {
        finishDump("");
        return;
    }
    gFirst += n;
    gTodo = [];
    integer i;
    for (i = 0; i < n; i++)
    {
        string k = llList2String(keys, i);
        if (llSubStringIndex(k, XP_PREFIX) == 0) gTodo += [k];
    }
    if (llGetListLength(gTodo) > 0) askRead();
    else askKeys();
}

default
{
    state_entry()
    {
        startDump();
    }

    on_rez(integer p)
    {
        llResetScript();
    }

    touch_start(integer n)
    {
        if (llDetectedKey(0) != llGetOwner()) return;
        if (gStep != STEP_IDLE)
        {
            llOwnerSay("Parlor inspect: already reading…");
            return;
        }
        startDump();
    }

    dataserver(key query, string data)
    {
        if (query != gReq) return;
        gReq = NULL_KEY;
        takeReply(data);
        if (!gOk && (integer)gRest == XP_ERROR_THROTTLED)
        {
            llSetTimerEvent(PAUSE_SEC);
            return;
        }
        if (gStep == STEP_FREE)
        {
            if (gOk) llOwnerSay("cn.free = " + gRest);
            else if ((integer)gRest == XP_ERROR_KEY_NOT_FOUND) llOwnerSay("cn.free = (missing)");
            else
            {
                finishDump(llGetExperienceErrorMessage((integer)gRest));
                return;
            }
            askKeys();
            return;
        }
        if (gStep == STEP_KEYS)
        {
            handleKeys();
            return;
        }
        if (gStep == STEP_READ)
        {
            string k = llList2String(gTodo, 0);
            if (gOk)
            {
                gOwners++;
                llOwnerSay(k + " = " + gRest);
            }
            else
            {
                gFailed++;
                llOwnerSay(k + " read failed: " + gRest);
            }
            nextOwner();
        }
    }

    timer()
    {
        if (gStep == STEP_IDLE) return;
        if (gStep == STEP_FREE) askFree();
        else if (gStep == STEP_KEYS) askKeys();
        else if (gStep == STEP_READ) askRead();
    }
}
