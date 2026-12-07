package com.marketsimulator.repository;

import com.marketsimulator.domain.DirectMessage;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface DirectMessageRepository extends JpaRepository<DirectMessage, Long> {

    @Query("SELECT m FROM DirectMessage m WHERE (m.sender.id = :u1 AND m.recipient.id = :u2) OR (m.sender.id = :u2 AND m.recipient.id = :u1) ORDER BY m.createdAt ASC, m.id ASC")
    List<DirectMessage> findConversation(@Param("u1") Long u1, @Param("u2") Long u2);

    List<DirectMessage> findByRecipientIdAndReadFalseOrderByCreatedAtDesc(Long recipientId);

    long countByRecipientIdAndReadFalse(Long recipientId);

    long countBySenderIdAndRecipientIdAndReadFalse(Long senderId, Long recipientId);

    @Modifying
    @Query("UPDATE DirectMessage m SET m.read = true WHERE m.sender.id = :senderId AND m.recipient.id = :recipientId AND m.read = false")
    int markConversationAsRead(@Param("senderId") Long senderId, @Param("recipientId") Long recipientId);
}
