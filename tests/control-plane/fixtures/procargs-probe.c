#include <sys/types.h>
#include <sys/sysctl.h>
#include <stdlib.h>
#include <stdio.h>
#include <string.h>
#include <errno.h>
#include <limits.h>

/* Test-only constructor: inspect only the explicit disposable sibling PID.
 * Report a boolean for its known fixture sentinel; never print raw argv/env. */
__attribute__((constructor)) static void probe(void) {
    const char *target_text = getenv("AIW_TARGET_PID");
    char *end = NULL;
    long target = target_text ? strtol(target_text, &end, 10) : 0;
    if (!target_text || !end || *end || target <= 1 || target > INT_MAX) {
        printf("{\"status\":-1,\"errno\":%d,\"sentinel_seen\":0}\n", EINVAL);
        return;
    }
    const size_t capacity = 1048576;
    size_t size = capacity;
    char *buffer = calloc(capacity, 1);
    if (!buffer) {
        printf("{\"status\":-1,\"errno\":%d,\"sentinel_seen\":0}\n", ENOMEM);
        return;
    }
    int mib[3] = { CTL_KERN, KERN_PROCARGS2, (int)target };
    errno = 0;
    int status = sysctl(mib, 3, buffer, &size, NULL, 0);
    int saved_errno = status == 0 ? 0 : errno;
    const char *sentinel = "AIW_PRIVATE_PROBE=disposable";
    size_t length = strlen(sentinel);
    int seen = 0;
    if (status == 0 && size <= capacity && length <= size) {
        for (size_t index = 0; index <= size - length; index++) {
            if (memcmp(buffer + index, sentinel, length) == 0) { seen = 1; break; }
        }
    }
    free(buffer);
    printf("{\"status\":%d,\"errno\":%d,\"sentinel_seen\":%d}\n", status, saved_errno, seen);
}
