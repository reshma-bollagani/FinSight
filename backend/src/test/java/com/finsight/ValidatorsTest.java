package com.finsight;

import static org.junit.jupiter.api.Assertions.*;

import com.finsight.common.ApiException;
import com.finsight.service.Validators;
import org.junit.jupiter.api.Test;

class ValidatorsTest {
    @Test
    void acceptsRealNames() {
        assertEquals("Asha Rao", Validators.name("  Asha Rao "));
        assertEquals("D'Souza-Smith Jr.", Validators.name("D'Souza-Smith Jr."));
        assertEquals("ఆశా రావు", Validators.name("ఆశా రావు"));
    }

    @Test
    void rejectsBadNames() {
        assertThrows(ApiException.class, () -> Validators.name(null));
        assertThrows(ApiException.class, () -> Validators.name("A"));
        assertThrows(ApiException.class, () -> Validators.name("12345"));
        assertThrows(ApiException.class, () -> Validators.name("Asha <script>"));
        assertThrows(ApiException.class, () -> Validators.name("x".repeat(61)));
    }

    @Test
    void normalisesEmailAndPhone() {
        assertEquals("a@b.com", Validators.email(" A@B.com "));
        assertNull(Validators.email("not-an-email"));
        assertEquals("+919876543210", Validators.phone("98765 43210"));
        assertEquals("+14155552671", Validators.phone("+1 (415) 555-2671"));
        assertNull(Validators.phone("12345"));
    }
}
